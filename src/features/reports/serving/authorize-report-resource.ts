import { ACTIVE_SOURCE_SQL } from "@/features/report-access/active-source";
import { withTransaction } from "@/infrastructure/database/transaction";
import { acquireArtifactReadLease } from "../storage/artifact-leases";
import { reportContentDir } from "../storage/report-storage";
import type { DisplayMode } from "../display-mode";
import type { verifyCapability } from "../report-capability";

/** 核对报告版本及授权来源；缓存命中之前也必须逐次执行。 */
export async function authorizeReportResource(grant: NonNullable<ReturnType<typeof verifyCapability>>) {
  // 每次请求先校验内容版本与授权来源，再处理缓存和文件流；
  // 分享撤销与面板成员变化只使对应来源失效，内容替换仍使全部旧凭证失效。
  let release: (() => void) | undefined;
  try {
    // 共享行锁只覆盖定位到租约登记的窗口，文件读取和流传输均不占用连接。
    return await withTransaction(async (client) => {
      const r = await client.query<{
        display_mode: DisplayMode;
        user_id: string;
        slug: string;
        title: string;
        revision_id: string;
        capability_epoch: number;
        version_number: number;
        snapshot_id: string;
        content_sha256: string | null;
        published_at: Date;
        template_key: string | null;
        storage_key: string | null;
      }>(
        `SELECT user_id, slug, title, revision_id, capability_epoch,
            version_number, snapshot_id, content_sha256, published_at,
            template_key, storage_key, display_mode
     FROM reports r WHERE r.id = $1
       AND ($2 = 'owner'
         OR ${ACTIVE_SOURCE_SQL}) LIMIT 1 FOR SHARE OF r`,
        [
          grant.reportId,
          grant.source.kind,
          grant.source.kind === "owner" ? null : grant.source.id,
          grant.source.kind === "owner" ? 0 : grant.source.epoch,
        ],
      );
      const row = r.rows[0];
      if (!row || row.revision_id !== grant.revisionId || row.capability_epoch !== grant.epoch) {
        return null;
      }

      let contentDir: string;
      try {
        contentDir = reportContentDir({
          userId: row.user_id,
          templateKey: row.template_key,
          storageKey: row.storage_key,
        });
      } catch {
        return null;
      }
      const releaseLease = acquireArtifactReadLease(contentDir);
      release = releaseLease;
      return { ...row, contentDir, releaseLease };
    });
  } catch (error) {
    release?.();
    throw error;
  }
}
