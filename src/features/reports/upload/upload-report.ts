import { withTransaction } from "@/infrastructure/database/transaction";
import { readSearchIndex, saveSearchIndex } from "../data/report-search";
import {publicationReceipt,type PublicationReceipt} from "./report-receipt";
import { reportOperation, type EditOperation } from "./report-operation";
import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { withStorageLocks } from "@/infrastructure/database/client";
import { uploadFileKind } from "./upload-file";
import { unzipStream } from "@/features/reports/upload/zip";
import type { PoolClient } from "pg";
import { logger } from "@/infrastructure/logging/logger";
import {
  assertSafeReportSlug,
  newReportStorageKey,
  reportArtifactDir,
  reportArtifactsDir,
  reportContentDir,
  UPLOAD_STAGING_DIR,
  REPORT_DATA_DIR,
} from "../storage/report-storage";
import { ensureStorageHeadroom, StorageCapacityError } from "../storage/storage-capacity";
import { newRevisionId } from "@/features/reports/report-capability";
import {
  MAX_PROJECT_BYTES,
  MAX_USER_TOTAL_BYTES,
  MAX_GUEST_TOTAL_BYTES,
  SITE_TOTAL_CAP_BYTES,
  SITE_TOTAL_WARN_BYTES,
  MAX_ZIP_BYTES,
} from "../storage/storage-limits";
import {
  computeDirectoryContentSha256,
  findPlatformAssetReferenceFile,
  generateSnapshotId,
  isSnapshotIdUniqueViolation,
  listSnapshotFiles,
} from "../storage/report-snapshot";
import { removeArtifactDirWhenIdle } from "../storage/artifact-leases";
import { validateReportMeta, type ReportMeta } from "./validate-report-meta";
import { UploadError, uploadFailure, type UploadFailure } from "@/features/reports/upload/upload-errors";

// ── 报告上传核心（新建 + 替换）──
// 网页端（/api/reports*，会话认证）与开放 API（/api/v1/reports*，令牌认证）
// 共用这一份业务实现：字段校验、配额、advisory lock 串行化、
// 临时目录转正/原子替换。任何规则改动只改这里。

export type UploadFile = { name: string; type: string; path: string; size: number };

type UploadResult=PublicationReceipt|UploadFailure;

const MAX_SNAPSHOT_ID_ATTEMPTS = 4;

/** 单文件大小校验：超限时返回结构化错误。 */
function assertFileSize(size: number): UploadFailure | null {
  if (size > MAX_ZIP_BYTES) {
    return uploadFailure("FILE_TOO_LARGE", {
      max: Math.round(MAX_ZIP_BYTES / 1024 / 1024),
    });
  }
  return null;
}

/** 全站总量闸门（调用方必须持有全站存储锁）：达上限返回结构化错误。 */
function checkSiteCap(siteTotal: number): UploadFailure | null {
  if (siteTotal > SITE_TOTAL_CAP_BYTES) {
    return uploadFailure("SITE_CAP_REACHED");
  }
  if (siteTotal >= SITE_TOTAL_WARN_BYTES) {
    logger.warn("storage", "site storage usage reached warning threshold", {
      usedGB: Number((siteTotal / 1024 ** 3).toFixed(2)),
      warnGB: Math.round(SITE_TOTAL_WARN_BYTES / 1024 ** 3),
      capGB: Math.round(SITE_TOTAL_CAP_BYTES / 1024 ** 3),
    });
  }
  return null;
}

type CurrentReport = {
  write_version: number;
  size_bytes: string;
  storage_key: string | null;
  date: string;
  sort_order: number | null;
};

type Target =
  | { kind: "create"; id: string; meta: ReportMeta }
  | { kind: "replace"; operation: EditOperation; meta?: ReportMeta };
type Staged = {
  index: Awaited<ReturnType<typeof readSearchIndex>>;
  tmp: string;
  projectBytes: number;
  contentSha256: string;
};

async function checkQuota(
  client: PoolClient,
  userId: string,
  current: CurrentReport | undefined,
  projectBytes: number,
): Promise<UploadFailure | null> {
  const {
    rows: [usage],
  } = await client.query<{
    user_bytes: string;
    site_bytes: string;
    guest_bytes: string;
    guest: boolean;
    uploads: number;
  }>(
    `SELECT COALESCE(SUM(r.size_bytes) FILTER (WHERE r.user_id = $1), 0)::text AS user_bytes,
            COALESCE(SUM(r.size_bytes), 0)::text AS site_bytes,
            COALESCE(SUM(r.size_bytes) FILTER (WHERE g.user_id IS NOT NULL), 0)::text AS guest_bytes,
            EXISTS (SELECT 1 FROM guest_sessions WHERE user_id = $1) AS guest,
            COUNT(r.storage_key) FILTER (WHERE r.user_id = $1)::int AS uploads
       FROM reports r LEFT JOIN guest_sessions g ON g.user_id = r.user_id`,
    [userId],
  );
  const delta = projectBytes - Number(current?.size_bytes ?? 0);
  if (usage.guest) {
    // 替换演示模板也会首次占用私有存储，不能通过模板绕过游客配额。
    if (!current?.storage_key && usage.uploads >= 1) return uploadFailure("GUEST_UPLOAD_LIMIT");
    if (Number(usage.guest_bytes) + delta > MAX_GUEST_TOTAL_BYTES)
      return uploadFailure("GUEST_STORAGE_LIMIT");
  }
  const used = Number(usage.user_bytes);
  if (used + delta > MAX_USER_TOTAL_BYTES) {
    const max = Math.round(MAX_USER_TOTAL_BYTES / 1024 ** 2);
    return current
      ? uploadFailure("USER_QUOTA_REPLACE_EXCEEDED", { max })
      : uploadFailure("USER_QUOTA_EXCEEDED", { max, used: Math.round(used / 1024 ** 2) });
  }
  return checkSiteCap(Number(usage.site_bytes) + delta);
}

async function stageReportPayload(file: UploadFile): Promise<Staged> {
  await fs.mkdir(REPORT_DATA_DIR, { recursive: true });
  await ensureStorageHeadroom(REPORT_DATA_DIR, MAX_PROJECT_BYTES);
  await fs.mkdir(UPLOAD_STAGING_DIR, { recursive: true, mode: 0o700 });
  const tmp = await fs.mkdtemp(path.join(UPLOAD_STAGING_DIR, "project-"));
  try {
    let projectBytes: number;
    const entryPath = path.join(tmp, "report.html");
    if (uploadFileKind(file) === "html") {
      await fs.copyFile(file.path, entryPath);
      projectBytes = file.size;
    } else {
      const result = await unzipStream(file.path, tmp);
      projectBytes = result.totalBytes;
      await fs.access(entryPath);
    }
    if (projectBytes <= 0) throw new Error("project payload is empty");
    const files = await listSnapshotFiles(tmp);
    const forbiddenHtml = await findPlatformAssetReferenceFile(files);
    if (forbiddenHtml) {
      throw new UploadError("UPLOAD_PLATFORM_ASSET_FORBIDDEN", {
        path: forbiddenHtml,
      });
    }
    const contentSha256 = await computeDirectoryContentSha256(tmp, files);
    return { tmp, projectBytes, contentSha256, index: await readSearchIndex(entryPath) };
  } catch (error) {
    await fs.rm(tmp, { recursive: true, force: true }).catch((cleanupError) => {
      logger.warn("upload", "failed to remove invalid upload staging dir", cleanupError as Error, {
        tmp,
      });
    });
    throw error;
  }
}

type Snapshot = { id: string; write_version: number; version_number: number; snapshot_id: string };

/** 单条语句发布全部元数据与存储指针，唯一索引冲突才允许重新分配快照号。 */
async function writeSnapshot(
  client: PoolClient,
  userId: string,
  slug: string,
  storageKey: string,
  staged: Staged,
  target: Target,
  sortOrder: number | null,
  receipt: ReturnType<typeof reportOperation>,
): Promise<Snapshot> {
  // 共享演示模板也没有内容摘要。首次发布私有快照从 v1 开始，之后逐次递增。
  const revision = newRevisionId();
  const { meta } = target;
  for (let attempt = 0; attempt < MAX_SNAPSHOT_ID_ATTEMPTS; attempt++) {
    const snapshotId = generateSnapshotId(staged.contentSha256, attempt);
    const values = [
      userId,
      slug,
      revision,
      storageKey,
      staged.projectBytes,
      snapshotId,
      staged.contentSha256,
      sortOrder,
      meta?.title,
      meta?.date,
      meta?.tag,
      meta?.tagColor,
      meta?.description,
      meta?.keywords,
      meta?.displayMode,
    ];
    try {
      return await withTransaction(async (tx) => {
        const result =
          target.kind === "create"
            ? await tx.query<Snapshot>(
                `INSERT INTO reports (
               user_id, slug, revision_id, storage_key, size_bytes, snapshot_id, content_sha256,
               sort_order, title, date, tag, tag_color, description, keywords, display_mode, id
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,COALESCE($15,'frame'),$16)
             RETURNING id, write_version, version_number, snapshot_id`,
                [...values, randomUUID()],
              )
            : await tx.query<Snapshot>(
                `UPDATE reports SET
               write_version = write_version + 1, revision_id = $3, storage_key = $4, size_bytes = $5, snapshot_id = $6,
               content_sha256 = $7, sort_order = $8, title = COALESCE($9, title),
               date = COALESCE($10, date), tag = COALESCE($11, tag),
               tag_color = COALESCE($12, tag_color), description = COALESCE($13, description),
               keywords = COALESCE($14, keywords), display_mode = COALESCE($15, display_mode),
               template_key = NULL, published_at = NOW(),
               version_number = CASE WHEN content_sha256 IS NULL THEN 1 ELSE version_number + 1 END
             WHERE user_id = $1 AND slug = $2
             RETURNING id, write_version, version_number, snapshot_id`,
                values,
              );
        if (!result.rows[0]) throw new Error("report disappeared during publication");
        const row = result.rows[0];
        await saveSearchIndex(tx, row.id, revision, staged.index);
        await receipt.record(tx, row.id, publication(slug, row, staged));
        return row;
      }, client);
    } catch (error) {
      if (!isSnapshotIdUniqueViolation(error)) throw error;
    }
  }
  throw new Error("snapshot id generation exhausted");
}

function publication(slug: string, row: Snapshot, staged: Staged) {
  return {
    ok: true as const,
    slug,
    writeVersion: row.write_version,
    versionNumber: row.version_number,
    snapshotId: row.snapshot_id,
    contentSha256: staged.contentSha256,
  };
}

async function publishReport(
  userId: string,
  slug: string,
  file: UploadFile,
  target: Target,
): Promise<UploadResult> {
  const invalid = (target.meta && validateReportMeta(target.meta)) ?? assertFileSize(file.size);
  if (invalid) return invalid;
  const storageKey = newReportStorageKey();
  const dir = reportArtifactDir(userId, storageKey);
  let staged: Staged;
  try {
    staged = await stageReportPayload(file);
  } catch (error) {
    if (error instanceof UploadError || error instanceof StorageCapacityError) {
      return error.toFailure();
    }
    return uploadFailure("UPLOAD_INVALID");
  }

  try {
    const published = await withStorageLocks(userId, async (client) => {
      const receipt =
        target.kind === "create"
          ? reportOperation(userId, target.id, target.meta, null, staged.contentSha256)
          : reportOperation(
              userId,
              target.operation.id,
              target.meta,
              { slug, version: target.operation.version },
              staged.contentSha256,
            );
      const replay = await receipt.replay(client,publicationReceipt);
      if (replay) return replay;
      const current =
        target.kind === "replace"
          ? (
              await client.query<CurrentReport>(
                `SELECT size_bytes::text, write_version, storage_key, date, sort_order
             FROM reports WHERE user_id = $1 AND slug = $2`,
                [userId, slug],
              )
            ).rows[0]
          : undefined;
      if (target.kind === "replace" && !current) return uploadFailure("REPORT_NOT_FOUND");
      if (target.kind === "replace" && current?.write_version !== target.operation.version)
        return uploadFailure("WRITE_CONFLICT");
      const quota = await checkQuota(client, userId, current, staged.projectBytes);
      if (quota) return quota;

      let sortOrder = current?.sort_order ?? null;
      if (target.meta && target.meta.date !== current?.date) {
        const order = await client.query<{ next: number }>(
          "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM reports WHERE user_id = $1 AND date = $2",
          [userId, target.meta.date],
        );
        sortOrder = order.rows[0].next;
      }

      await fs.mkdir(reportArtifactsDir(userId), { recursive: true });
      await fs.rename(staged.tmp, dir);
      let snapshot: Snapshot;
      try {
        snapshot = await writeSnapshot(
          client,
          userId,
          slug,
          storageKey,
          staged,
          target,
          sortOrder,
          receipt,
        );
      } catch (error) {
        // 写入可能已提交。持锁用原会话核实，无法核实时保留两个版本供后台按指针回收。
        const check = await client.query<Snapshot>(
          "SELECT version_number, snapshot_id, id, write_version FROM reports WHERE user_id = $1 AND storage_key = $2",
          [userId, storageKey],
        );
        if (!check.rows[0]) {
          await fs.rm(dir, { recursive: true, force: true });
          logger.error("upload", "snapshot write rolled back", error as Error);
          return uploadFailure(target.kind === "create" ? "SAVE_FAILED" : "REPLACE_FAILED");
        }
        snapshot = check.rows[0];
      }
      return { ok: true as const, snapshot, previous: current?.storage_key };
    });
    if (!published.ok || !("snapshot" in published)) return published;
    if (published.previous) {
      await removeArtifactDirWhenIdle(
        reportContentDir({ userId, storageKey: published.previous }),
        (error) => {
          logger.warn("upload", "old revision left for background cleanup", error as Error, {
            userId,
            slug,
          });
        },
      );
    }
    return publication(slug, published.snapshot, staged);
  } catch (error) {
    logger.error("upload", "report publication failed", error as Error, { userId, slug });
    return uploadFailure("UNKNOWN_RESULT");
  } finally {
    await fs.rm(staged.tmp, { recursive: true, force: true }).catch((error) => {
      logger.warn("upload", "failed to remove upload staging dir", error as Error, { userId, slug });
    });
  }
}

export function createReport(
  userId: string,
  meta: ReportMeta,
  file: UploadFile,
  id: string,
): Promise<UploadResult> {
  return publishReport(userId, `r_${randomUUID().slice(0, 8)}`, file, { kind: "create", meta, id });
}

export async function replaceReportFile(
  userId: string,
  slug: string,
  file: UploadFile,
  operation: EditOperation,
  meta?: ReportMeta,
): Promise<UploadResult> {
  try {
    assertSafeReportSlug(slug);
  } catch {
    return uploadFailure("REPORT_NOT_FOUND");
  }
  return publishReport(userId, slug, file, { kind: "replace", meta, operation });
}
