import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { db } from "@/infrastructure/database/client";
import { uploadFailure } from "./upload-errors";
import type { z } from "zod";
import type { WriteReceipt } from "./report-receipt";
import type { ReportMeta } from "./validate-report-meta";

export type EditOperation = { id: string; version: number };

/** 绑定规范化后的业务字段，不依赖压缩包时间戳、表单顺序或随机生成的目标编号。 */
export function reportOperation(
  userId: string,
  id: string,
  meta: ReportMeta | undefined,
  target: { slug: string; version: number } | null,
  content?: string,
) {
  const digest = createHash("sha256")
    .update(
      JSON.stringify([
        target?.slug,
        target?.version,
        content,
        meta?.displayMode ?? (target ? null : "frame"),
        meta?.title,
        meta?.date,
        meta?.tag,
        meta?.tagColor,
        meta?.description,
        meta?.keywords,
      ]),
    )
    .digest("hex");
  return {
    async replay<T extends WriteReceipt>(client: PoolClient, schema: z.ZodType<T>) {
      const {
        rows: [row],
      } = await client.query<{ digest: string; result: unknown; report_id: string | null }>(
        "SELECT digest, result, report_id FROM report_operations WHERE user_id = $1 AND operation_id = $2",
        [userId, id],
      );
      if (!row) return null;
      if (row.digest !== digest) return uploadFailure("KEY_CONFLICT");
      return row.report_id ? schema.parse(row.result) : uploadFailure("REPORT_NOT_FOUND");
    },
    async record(client: PoolClient, reportId: string, result: WriteReceipt) {
      await client.query(
        "INSERT INTO report_operations (user_id, operation_id, digest, result, report_id) VALUES ($1,$2,$3,$4,$5)",
        [userId, id, digest, result, reportId],
      );
    },
  };
}

export async function purgeReportOperations() {
  await db.query("DELETE FROM report_operations WHERE created_at < NOW() - INTERVAL '7 days'");
}
