import type { Migration } from "./migration";

export const REVIEW_ITEM_CHANGES: Migration = {
  version: 37,
  name: "review-item-changes",
  statements: [
    "ALTER TABLE report_review_items ADD COLUMN changes jsonb NOT NULL DEFAULT '[]'::jsonb",
  ],
};
