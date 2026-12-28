import type { Migration } from "./migration";

/**
 * 汇报审阅与批注叠加层（零文件复制，完全复用原汇报快照）：
 * - report_reviews：审阅记录（审阅本），支持多份并行、跨设备续改、可选 4 位密码保护与归档锁定
 * - report_review_items：审阅记录内的每条批注（方框/圆圈/箭头/画笔/图钉/划词/章节/整篇）
 * - report_review_replies：批注下的多轮回复讨论
 */
export const REPORT_REVIEWS: Migration = {
  version: 36,
  name: "report-reviews",
  statements: [
    `CREATE TABLE report_reviews (
       id                 TEXT PRIMARY KEY,
       report_id          TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
       review_code        TEXT NOT NULL UNIQUE
                            CHECK (review_code ~ '^[a-z0-9]{8}$'),
       title              TEXT NOT NULL
                            CHECK (char_length(title) BETWEEN 1 AND 40),
       summary            TEXT NOT NULL DEFAULT ''
                            CHECK (char_length(summary) <= 2000),
       verdict            TEXT NOT NULL DEFAULT 'none'
                            CHECK (verdict IN ('none', 'approved', 'changes_requested', 'commented')),
       source_kind        TEXT NOT NULL
                            CHECK (source_kind IN ('owner', 'share', 'board')),
       source_id          TEXT,
       version_number     INTEGER NOT NULL CHECK (version_number >= 1),
       snapshot_id        TEXT NOT NULL,
       password_hash      TEXT,
       access_epoch       INTEGER NOT NULL DEFAULT 0 CHECK (access_epoch >= 0),
       owner_only         BOOLEAN NOT NULL DEFAULT FALSE,
       locked_at          TIMESTAMPTZ,
       created_by_user_id TEXT,
       next_pin_number    INTEGER NOT NULL DEFAULT 1 CHECK (next_pin_number >= 1),
       created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
    `CREATE INDEX report_reviews_report_updated_idx
       ON report_reviews (report_id, updated_at DESC)`,
    `CREATE TABLE report_review_items (
       id              TEXT PRIMARY KEY,
       review_id       TEXT NOT NULL REFERENCES report_reviews(id) ON DELETE CASCADE,
       pin_number      INTEGER NOT NULL CHECK (pin_number >= 1),
       anchor_type     TEXT NOT NULL
                         CHECK (anchor_type IN ('annotation_shape', 'text_quote', 'section', 'document')),
       anchor_payload  JSONB NOT NULL DEFAULT '{}'::jsonb,
       category        TEXT NOT NULL DEFAULT 'suggestion'
                         CHECK (category IN ('question', 'suggestion', 'decision', 'note')),
       body            TEXT NOT NULL DEFAULT ''
                         CHECK (char_length(body) <= 2000),
       resolution      TEXT NOT NULL DEFAULT 'open'
                         CHECK (resolution IN ('open', 'resolved', 'wontfix')),
       resolved_at     TIMESTAMPTZ,
       version_number  INTEGER NOT NULL CHECK (version_number >= 1),
       snapshot_id     TEXT NOT NULL,
       created_by_role TEXT NOT NULL CHECK (created_by_role IN ('owner', 'reviewer')),
       created_by_name TEXT NOT NULL CHECK (char_length(created_by_name) BETWEEN 1 AND 40),
       created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       UNIQUE (review_id, pin_number)
     )`,
    `CREATE INDEX report_review_items_review_pin_idx
       ON report_review_items (review_id, pin_number ASC)`,
    `CREATE TABLE report_review_replies (
       id          TEXT PRIMARY KEY,
       item_id     TEXT NOT NULL REFERENCES report_review_items(id) ON DELETE CASCADE,
       author_role TEXT NOT NULL CHECK (author_role IN ('owner', 'reviewer')),
       author_name TEXT NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 40),
       body        TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
       created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
    `CREATE INDEX report_review_replies_item_created_idx
       ON report_review_replies (item_id, created_at ASC)`,
  ],
};
