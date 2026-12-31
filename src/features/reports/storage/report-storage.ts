import { promises as fs } from "fs";
import type { Dirent } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { serverEnv } from "@/infrastructure/environment/server";
import { withStorageLocks } from "@/infrastructure/database/client";
import { hasActiveArtifactReaders } from "./artifact-leases";
import { logger } from "@/infrastructure/logging/logger";

// 运行时报告数据必须与代码和只读模板分离。所有环境都显式配置（always
// 必需，缺失由 serverEnv 抛错），避免开发环境悄悄写回 checkout，
// 继而把代码目录误当成正式数据卷。
export const REPORT_DATA_DIR = path.resolve(
  /* turbopackIgnore: true */ serverEnv.REPORTS_DATA_DIR,
);
// 未解析完的上传只落在当前实例的数据卷内，避免跨实例扫描系统临时目录。
export const UPLOAD_STAGING_DIR = path.join(REPORT_DATA_DIR, ".uploads");
const REPORT_TRASH_DIR = path.join(REPORT_DATA_DIR, ".trash");
export const REPORT_DEMO_TEMPLATES_DIR = path.join(
  process.cwd(),
  "reports",
  "demo-templates",
);

// 模板 key 永远由服务端允许列表映射，不把数据库字符串当文件路径。
// 即使数据库被意外写入 ../，也无法越界读取服务器文件。
const DEMO_TEMPLATE_KEYS = [
  "tpl-01",
  "tpl-02",
  "tpl-03",
  "tpl-04",
  "tpl-05",
] as const;
export type DemoTemplateKey = (typeof DEMO_TEMPLATE_KEYS)[number];
const DEMO_TEMPLATE_KEY_SET = new Set<string>(DEMO_TEMPLATE_KEYS);

function containsPath(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
}

function assertSafeDataDir(checkout: string, data: string): void {
  if (containsPath(checkout, data) || containsPath(data, checkout) || data === path.parse(data).root) {
    throw new Error("REPORTS_DATA_DIR must be separate from the application checkout");
  }
}

assertSafeDataDir(process.cwd(), REPORT_DATA_DIR);

export async function validateReportStorageConfiguration(): Promise<void> {
  await fs.mkdir(REPORT_DATA_DIR, { recursive: true });
  // 同时解析符号链接和字面路径；看似位于外部、实际指回 checkout 的目录
  // 仍属于不安全的数据位置。
  const [realCheckout, realData] = await Promise.all([
    fs.realpath(process.cwd()),
    fs.realpath(REPORT_DATA_DIR),
  ]);
  assertSafeDataDir(realCheckout, realData);
}

export function userReportsDir(userId: string): string {
  if (!userId || userId.startsWith(".") || /[\\/\0]/.test(userId)) {
    throw new Error("Invalid user id for report storage");
  }
  return path.join(/* turbopackIgnore: true */ REPORT_DATA_DIR, userId);
}

/** 校验报告 slug 可安全用作单个路径 segment。 */
export function assertSafeReportSlug(slug: string): void {
  if (!slug || slug === "." || slug === ".." || /[\\/\0]/.test(slug)) {
    throw new Error("Invalid report slug for storage");
  }
}

const STORAGE_KEY_RE = /^a_[0-9a-f]{32}$/;

export function newReportStorageKey(): string {
  return `a_${randomUUID().replaceAll("-", "")}`;
}

export function reportArtifactsDir(userId: string): string {
  return path.join(userReportsDir(userId), "artifacts");
}

/** 校验不透明服务端 key 之后才解析不可变 artifact 目录 */
export function reportArtifactDir(userId: string, storageKey: string): string {
  if (!STORAGE_KEY_RE.test(storageKey)) {
    throw new Error("Invalid report storage key");
  }
  return path.join(reportArtifactsDir(userId), storageKey);
}

function isDemoTemplateKey(value: string): value is DemoTemplateKey {
  return DEMO_TEMPLATE_KEY_SET.has(value);
}

/** 经严格白名单解析服务端掌管的不可变演示模板 */
export function demoTemplateDir(templateKey: string): string {
  if (!isDemoTemplateKey(templateKey)) {
    throw new Error("Unknown report template key");
  }
  return path.join(REPORT_DEMO_TEMPLATES_DIR, templateKey);
}

/**
 * 解析报告行的内容根目录。用户报告走私有存储；
 * 游客演示在文件被替换前共用一份只读模板。
 */
export function reportContentDir(report: {
  userId: string;
  templateKey?: string | null;
  storageKey?: string | null;
}): string {
  if (report.templateKey) return demoTemplateDir(report.templateKey);
  if (report.storageKey) {
    return reportArtifactDir(report.userId, report.storageKey);
  }
  throw new Error("Report content pointer is missing");
}

type TrashManifest = {
  version: 1;
  kind: "account" | "guest";
  userId: string;
  payload: string;
};

type TrashMove = {
  original: string;
  trashed: string | null;
  manifest: string | null;
};

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

// 权限或磁盘故障不能当作文件缺失，否则恢复任务可能删除唯一的清单。
async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.lstat(target);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function listDirectory(dir: string): Promise<Dirent[]> {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

async function stageInTrash(
  original: string,
  details: Omit<TrashManifest, "version" | "payload">,
): Promise<TrashMove> {
  // 源头不存在即没有数据需要入回收站：直接返回，不落 manifest。
  if (!(await pathExists(original))) {
    return { original, trashed: null, manifest: null };
  }
  await fs.mkdir(REPORT_TRASH_DIR, { recursive: true });
  const key = randomUUID();
  const payloadName = `${key}.data`;
  const trashed = path.join(REPORT_TRASH_DIR, payloadName);
  const manifest = path.join(REPORT_TRASH_DIR, `${key}.json`);
  const handle = await fs.open(manifest, "wx", 0o600);
  try {
    await handle.writeFile(
      JSON.stringify({ version: 1, ...details, payload: payloadName }),
      "utf8",
    );
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.rename(original, trashed);
    return { original, trashed, manifest };
  } catch (error) {
    if (isMissing(error)) {
      await fs.rm(manifest, { force: true });
      return { original, trashed: null, manifest: null };
    }
    await fs.rm(manifest, { force: true }).catch(() => {});
    throw error;
  }
}

export async function moveUserDirToTrash(
  userId: string,
  reason: "account" | "guest",
): Promise<TrashMove> {
  return stageInTrash(userReportsDir(userId), { kind: reason, userId });
}

export async function restoreTrashedDir(
  original: string,
  trashed: string | null,
  manifest?: string | null,
): Promise<void> {
  if (!trashed) return;
  // POSIX rename 可以替换空目录，恢复时同样要保留已有目录。
  if (await pathExists(original)) throw new Error("storage restore destination already exists");
  await fs.mkdir(path.dirname(original), { recursive: true });
  await fs.rename(trashed, original);
  if (manifest) await fs.rm(manifest, { force: true });
}

export async function removeTrashedDir(
  trashed: string | null,
  manifest?: string | null,
): Promise<void> {
  if (!trashed) return;
  await fs.rm(trashed, { recursive: true, force: true, maxRetries: 3 });
  if (manifest) await fs.rm(manifest, { force: true });
}

function isManifest(value: unknown): value is TrashManifest {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<TrashManifest>;
  return (
    item.version === 1 &&
    (item.kind === "account" || item.kind === "guest") &&
    typeof item.userId === "string" &&
    typeof item.payload === "string" &&
    /^[0-9a-f-]+\.data$/i.test(item.payload)
  );
}

async function recoverTrashManifest(name: string): Promise<void> {
  const manifestPath = path.join(REPORT_TRASH_DIR, name);
  let raw: string;
  try {
    raw = await fs.readFile(manifestPath, "utf8");
  } catch (error) {
    if (isMissing(error)) return;
    throw error;
  }
  let manifest: TrashManifest;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isManifest(parsed) || parsed.payload !== name.replace(/\.json$/, ".data")) {
      throw new Error("invalid trash manifest");
    }
    manifest = parsed;
  } catch (error) {
    if (await isOlderThan(manifestPath, recoveryRetentionMs())) {
      await fs.rm(manifestPath, { force: true });
      logger.warn("storage-recovery", "removed invalid trash manifest past retention", {
        entry: name,
      });
    } else {
      logger.warn("storage-recovery", "trash manifest unparsable; kept for now", error as Error, {
        entry: name,
      });
    }
    return;
  }
  const payload = path.join(REPORT_TRASH_DIR, manifest.payload);
  // 判定归属和恢复目录在同一把锁内完成，避免用户在快照之后被删除。
  const discard = await withStorageLocks(manifest.userId, async (client) => {
    if (!(await pathExists(payload))) {
      await fs.rm(manifestPath, { force: true });
      return false;
    }
    const user = await client.query('SELECT 1 FROM "user" WHERE id = $1', [manifest.userId]);
    if (!user.rowCount) return true;
    await restoreTrashedDir(userReportsDir(manifest.userId), payload, manifestPath);
    logger.warn("storage-recovery", "restored storage data with uncommitted delete", {
      kind: manifest.kind,
      userId: manifest.userId,
    });
    return false;
  });
  // 已提交删除的目录使用唯一名称，递归清理不占用全站锁。
  if (discard) await removeTrashedDir(payload, manifestPath);
}

/**
 * 跨资源删除的崩溃恢复：目录被隐藏前先持久化 manifest。
 * 启动时按数据库状态决定恢复 payload（删除未提交）还是清除（删除已提交）。
 */
export async function purgeTrash(): Promise<void> {
  // 删除方也持有全局锁。先取得完整目录清单，逐项恢复时重新确认用户归属。
  const entries = await withStorageLocks(null, () => listDirectory(REPORT_TRASH_DIR));
  const manifests = entries.filter(
    (entry) => entry.isFile() && entry.name.endsWith(".json"),
  );
  const failures: unknown[] = [];
  for (const entry of manifests) {
    try {
      await recoverTrashManifest(entry.name);
    } catch (error) {
      failures.push(error);
      logger.error("storage-recovery", "trash recovery failed; data kept", error as Error, {
        entry: entry.name,
      });
    }
  }
  const known = new Set(
    manifests.flatMap((entry) => [entry.name, entry.name.replace(/\.json$/, ".data")]),
  );
  const unknown = entries.filter((entry) => !known.has(entry.name));
  let removedUnknown = 0;
  for (const entry of unknown) {
    const full = path.join(REPORT_TRASH_DIR, entry.name);
    if (!(await isOlderThan(full, recoveryRetentionMs()))) continue;
    await fs.rm(full, { recursive: true, force: true, maxRetries: 3 });
    removedUnknown += 1;
  }
  if (unknown.length > removedUnknown) {
    logger.warn("storage-recovery", "manifest-less trash data kept until retention ends", {
      count: unknown.length - removedUnknown,
    });
  }
  if (failures.length) throw new AggregateError(failures, "trash recovery incomplete");
}

function orphanGraceMs(): number {
  // int 项：缺省回落 60 分钟，非法值在启动校验即拒绝
  return serverEnv.STORAGE_ORPHAN_GRACE_MINUTES * 60 * 1000;
}

function recoveryRetentionMs(): number {
  return serverEnv.STORAGE_RECOVERY_RETENTION_HOURS * 60 * 60 * 1000;
}

async function isOlderThan(full: string, ageMs: number): Promise<boolean> {
  try {
    const stat = await fs.lstat(full);
    return Date.now() - stat.mtimeMs >= ageMs;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function removeIfStale(full: string, graceMs: number): Promise<boolean> {
  if (!(await isOlderThan(full, graceMs))) return false;
  await fs.rm(full, { recursive: true, force: true, maxRetries: 3 });
  return true;
}

/**
 * 用数据库指针核对持久卷。只清理超过宽限期的数据，
 * 避免把正在流式写入/暂存的上传误判为孤儿；全站存储锁
 * 在所有实例间关闭「先落盘、后切库」的短暂窗口。
 */
export async function purgeOrphanedReportStorage(): Promise<{ removed: number }> {
  let removed = 0;
  // 先确定候选目录，再读取数据库。已发布的目录键永不复用，扫描中途转正的目录
  // 要么未进入候选集，要么已被锁内读取的指针保护。
  const candidates: { userId: string; dir: string; key?: string }[] = [];
  await fs.mkdir(REPORT_DATA_DIR, { recursive: true });
  const grace = orphanGraceMs();
  const userEntries = await fs.readdir(REPORT_DATA_DIR, { withFileTypes: true });

  for (const userEntry of userEntries) {
    if (!userEntry.isDirectory() || userEntry.name === ".trash") continue;
    const userId = userEntry.name;
    if (userId === path.basename(UPLOAD_STAGING_DIR)) {
      const userDir = UPLOAD_STAGING_DIR;
      for (const entry of await listDirectory(userDir)) {
        if (entry.isDirectory() && await removeIfStale(path.join(userDir, entry.name), grace)) {
          removed += 1;
        }
      }
      continue;
    }
    if (userId.startsWith(".")) continue;
    const userDir = userReportsDir(userId);
    if (await isOlderThan(userDir, grace)) candidates.push({ userId, dir: userDir });
    const entries = await listDirectory(userDir);
    const root = entries.find((entry) => entry.name === "artifacts");
    if (!root) continue;
    if (!root.isDirectory()) throw new Error("invalid storage directory type");
    const artifacts = reportArtifactsDir(userId);
    for (const item of await listDirectory(artifacts)) {
      const dir = path.join(artifacts, item.name);
      if (STORAGE_KEY_RE.test(item.name) && item.isDirectory() && await isOlderThan(dir, grace)) {
        candidates.push({ userId, dir, key: item.name });
      }
    }
  }

  const { knownUsers, currentArtifacts } = await withStorageLocks(null, async (client) => {
    const { rows: reports } = await client.query<{ user_id: string; storage_key: string }>(
      "SELECT user_id, storage_key FROM reports WHERE storage_key IS NOT NULL",
    );
    const { rows: users } = await client.query<{ id: string }>('SELECT id FROM "user"');
    return {
      knownUsers: new Set(users.map((row) => row.id)),
      currentArtifacts: new Set(reports.map((row) => `${row.user_id}\0${row.storage_key}`)),
    };
  });

  for (const { userId, dir, key } of candidates) {
    if (!key) {
      if (knownUsers.has(userId)) continue;
    } else if (!knownUsers.has(userId) || currentArtifacts.has(`${userId}\0${key}`) || hasActiveArtifactReaders(dir)) {
      continue;
    }
    if (await removeIfStale(dir, grace)) removed += 1;
  }

  if (removed > 0) logger.info("storage", "orphaned storage purged", { removed });
  return { removed };
}
