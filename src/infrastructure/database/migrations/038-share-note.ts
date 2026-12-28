import type { Migration } from "./migration";
export const SHARE_NOTE: Migration = {
  version: 38,
  name: "share-note",
  statements: [
    "ALTER TABLE report_shares ADD COLUMN note varchar(40) NOT NULL DEFAULT ''",
  ],
};
