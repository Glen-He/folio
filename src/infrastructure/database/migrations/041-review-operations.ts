import type { Migration } from "./migration";

export const REVIEW_OPERATIONS: Migration = {
  version: 41,
  name: "review-operations",
  statements: [
    `CREATE TABLE review_operations (
       report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
       operation_id UUID NOT NULL,
       digest TEXT NOT NULL,
       target_id TEXT NOT NULL,
       created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       PRIMARY KEY (report_id, operation_id)
     )`,
    "CREATE INDEX review_operations_age ON review_operations(created_at)",
  ],
};
