import { logger } from "@/infrastructure/logging/logger";
import { Rollback, withTransaction } from "@/infrastructure/database/transaction";
import { withStorageLocks } from "@/infrastructure/database/client";
import { validateReportMeta, type ReportMeta } from "./validate-report-meta";
import { uploadFailure, type UploadFailure } from "@/features/reports/upload/upload-errors";

import { reportOperation, type EditOperation } from "./report-operation";

import { writeReceipt, type WriteReceipt } from "./report-receipt";

type UpdateReportMetaResult = WriteReceipt | UploadFailure;

/** 更新报告元信息（不含文件） */
export async function updateReportMeta(
  userId: string,
  slug: string,
  meta: ReportMeta,
  operation: EditOperation,
): Promise<UpdateReportMetaResult> {
  const invalid = validateReportMeta(meta);
  if (invalid) return invalid;
  const receipt = reportOperation(userId, operation.id, meta, { slug, version: operation.version });
  try {
    return await withStorageLocks(
      userId,
      (session) =>
        withTransaction<UpdateReportMetaResult>(async (client) => {
          const replay = await receipt.replay(client, writeReceipt);
          if (replay) return replay;
          const current = await client.query<{
            id: string;
            write_version: number;
            date: string;
            sort_order: number | null;
          }>(
            `SELECT id, write_version, date, sort_order FROM reports
           WHERE user_id = $1 AND slug = $2 FOR UPDATE`,
            [userId, slug],
          );
          if (!current.rows[0]) {
            return new Rollback(uploadFailure("REPORT_NOT_FOUND"));
          }
          if (current.rows[0].write_version !== operation.version)
            return new Rollback(uploadFailure("WRITE_CONFLICT"));
          let sortOrder = current.rows[0].sort_order;
          if (meta.date !== current.rows[0].date) {
            const target = await client.query<{ m: number }>(
              `SELECT COALESCE(MAX(sort_order), -1) AS m
             FROM reports WHERE user_id = $1 AND date = $2`,
              [userId, meta.date],
            );
            sortOrder = Number(target.rows[0]?.m ?? -1) + 1;
          }
          await client.query(
            `UPDATE reports
           SET write_version = write_version + 1, title = $1, date = $2, tag = $3, tag_color = $4,
               description = $5, keywords = $6, sort_order = $7,
               capability_epoch = capability_epoch + CASE
                 WHEN $10::text IS NOT NULL AND display_mode <> $10 THEN 1 ELSE 0 END,
               display_mode = COALESCE($10, display_mode)
           WHERE user_id = $8 AND slug = $9`,
            [
              meta.title,
              meta.date,
              meta.tag,
              meta.tagColor,
              meta.description,
              meta.keywords,
              sortOrder,
              userId,
              slug,
              meta.displayMode ?? null,
            ],
          );
          const result = { ok: true as const, slug, writeVersion: operation.version + 1 };
          await receipt.record(client, current.rows[0].id, result);
          return result;
        }, session),
      { global: false },
    );
  } catch (error) {
    logger.error("upload", "metadata write failed", error as Error);
    return uploadFailure("UNKNOWN_RESULT");
  }
}
