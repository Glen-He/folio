import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { db } from "@/infrastructure/database/client";
import { deriveKey } from "@/infrastructure/security/derive-key";
import { serverEnv } from "@/infrastructure/environment/server";
import type { AuthorizedReviewContext } from "./review-access";
import { ReviewError } from "./review-errors";

/** 回执不保存密码、正文或截图。必须先通过当前权限检查，再从当前记录重建结果。 */
export async function reviewOperation(
  client: PoolClient,
  ctx: AuthorizedReviewContext,
  id: string,
  target: string[],
  input: unknown,
) {
  const digest = createHmac("sha256", deriveKey(serverEnv.SHARE_SECRET, "review-operation:v1"))
    .update(JSON.stringify([ctx.snapshotId, ctx.sourceKind, ctx.sourceId, ctx.isOwner, target, input]))
    .digest("hex");
  const params = [ctx.reportId, id];
  const {
    rows: [row],
  } = await client.query<{ digest: string; target_id: string }>(
    "SELECT digest, target_id FROM review_operations WHERE report_id=$1 AND operation_id=$2",
    params,
  );
  if (row && row.digest !== digest) throw new ReviewError("OPERATION_CONFLICT");
  return {
    previous: row?.target_id,
    async record(targetId: string) {
      // 不同审阅锁可以并行写入，同一操作编号的竞争由唯一约束裁决，失败方回滚业务写入。
      const result = await client.query(
        `INSERT INTO review_operations (report_id, operation_id, digest, target_id) VALUES ($1,$2,$3,$4)
         ON CONFLICT (report_id, operation_id) DO NOTHING`,
        [...params, digest, targetId],
      );
      if (!result.rowCount) throw new ReviewError("OPERATION_CONFLICT");
    },
  };
}

export async function purgeReviewOperations() {
  await db.query("DELETE FROM review_operations WHERE created_at < NOW() - INTERVAL '7 days'");
}
