import type { Migration } from "./migration";

// 删除保留编号和摘要，避免旧请求重新创建汇报。只允许仍指向原记录的回执返回成功。
export const REPORT_OPERATION_TARGET: Migration = {
  version: 42,
  name: "report-operation-target",
  statements: [
    "ALTER TABLE report_operations ADD COLUMN report_id TEXT REFERENCES reports(id) ON DELETE SET NULL",
    `UPDATE report_operations op SET report_id = r.id FROM reports r
       WHERE r.user_id = op.user_id AND r.slug = op.result->>'slug'`,
    "CREATE INDEX report_operations_target ON report_operations(report_id)",
  ],
};
