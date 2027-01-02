import type { Migration } from "./migration";

export const WRITE_OPERATIONS: Migration = {
  version: 40,
  name: "write-operations",
  statements: [
    "ALTER TABLE reports ADD COLUMN write_version INTEGER NOT NULL DEFAULT 1 CHECK (write_version > 0)",
    `CREATE TABLE report_operations (
       user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
       operation_id UUID NOT NULL,
       digest TEXT NOT NULL,
       result JSONB NOT NULL,
       created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       PRIMARY KEY (user_id, operation_id)
     )`,
    "CREATE INDEX report_operations_age ON report_operations(created_at)",
    `CREATE TABLE report_search_index (
       report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
       revision_id TEXT NOT NULL,
       format INTEGER NOT NULL,
       terms TEXT NOT NULL,
       document TEXT NOT NULL
     )`,
  ],
};
