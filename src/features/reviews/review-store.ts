import type { PoolClient } from "pg";
import { withTransaction } from "@/infrastructure/database/transaction";
import { randomBytes } from "node:crypto";
import { db } from "@/infrastructure/database/client";
import {
  sanitizeReviewAnchor,
  type ReviewAnchorPayload,
  type ReviewAnchorType,
} from "@/features/report-protocol/report-review-protocol";
import { resolveCustomDisplayName } from "@/features/identity/display-name";
import { generateShareToken, hashSharePassword } from "@/features/sharing/report-share";
import {
  isValidReviewCode,
  normalizeReviewPasscode,
  reviewUnlockCookieName,
  verifyReviewUnlockProof,
  type AuthorizedReviewContext,
} from "./review-access";
import { reviewOperation } from "./review-operation";
import { ReviewError } from "./review-errors";
import type {
  PendingReview,
  ReviewChange,
  ReviewAuthorRole,
  ReviewCategory,
  ReviewDetailView,
  ReviewItemView,
  ReviewReplyView,
  ReviewResolution,
  ReviewSourceKind,
  ReviewSummaryView,
  ReviewVerdict,
} from "./review-types";

const MAX_REVIEWS_PER_REPORT = 30;
const MAX_ITEMS_PER_REVIEW = 100;
export const MAX_REPLIES_PER_ITEM = 50;

const VALID_CATEGORIES = new Set<ReviewCategory>(["question", "suggestion", "decision", "note"]);

const VALID_RESOLUTIONS = new Set<ReviewResolution>(["open", "resolved", "wontfix"]);

const VALID_VERDICTS = new Set<ReviewVerdict>(["none", "approved", "changes_requested", "commented"]);

type CookieLookup = (name: string) => string | undefined;

type ReviewDbRow = {
  id: string;
  report_id: string;
  review_code: string;
  title: string;
  summary: string;
  verdict: ReviewVerdict;
  source_kind: ReviewSourceKind;
  source_id: string | null;
  version_number: number;
  snapshot_id: string;
  password_hash: string | null;
  access_epoch: number;
  owner_only: boolean;
  locked_at: Date | null;
  created_by_user_id: string | null;
  next_pin_number: number;
  created_at: Date;
  updated_at: Date;
  item_count?: string | number;
  open_count?: string | number;
  resolved_count?: string | number;
};

type ItemDbRow = {
  id: string;
  review_id: string;
  pin_number: number;
  anchor_type: ReviewAnchorType;
  anchor_payload: ReviewAnchorPayload & {
    thumbnail?: string;
    thumbnailVersion?: number;
    previousAnchor?: {
      type: ReviewAnchorType;
      payload: ReviewAnchorPayload;
      version: number;
      snapshot: string;
      expires: number;
    };
  };
  category: ReviewCategory;
  body: string;
  resolution: ReviewResolution;
  changes?: ReviewChange[];
  resolved_at: Date | null;
  version_number: number;
  snapshot_id: string;
  created_by_role: ReviewAuthorRole;
  created_by_name: string;
  created_at: Date;
  updated_at: Date;
};

type ReplyDbRow = {
  id: string;
  item_id: string;
  author_role: ReviewAuthorRole;
  author_name: string;
  body: string;
  created_at: Date;
  updated_at: Date;
};

function newId(): string {
  return randomBytes(16).toString("hex");
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isUnlockedForRow(
  row: Pick<ReviewDbRow, "id" | "review_code" | "password_hash" | "access_epoch">,
  isOwner: boolean,
  getCookie: CookieLookup,
): boolean {
  if (isOwner || !row.password_hash) return true;
  const proof = getCookie(reviewUnlockCookieName(row.review_code));
  return verifyReviewUnlockProof(row.id, row.access_epoch, proof);
}

function toSummaryView(row: ReviewDbRow, unlocked: boolean): ReviewSummaryView {
  return {
    id: row.id,
    code: row.review_code,
    title: row.title,
    verdict: row.verdict,
    sourceKind: row.source_kind,
    versionNumber: row.version_number,
    snapshotId: row.snapshot_id,
    hasPassword: Boolean(row.password_hash),
    unlocked,
    ownerOnly: row.owner_only,
    locked: Boolean(row.locked_at),
    lockedAt: row.locked_at ? row.locked_at.toISOString() : null,
    itemCount: Number(row.item_count ?? 0),
    openCount: Number(row.open_count ?? 0),
    resolvedCount: Number(row.resolved_count ?? 0),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toReplyView(row: ReplyDbRow): ReviewReplyView {
  return {
    id: row.id,
    itemId: row.item_id,
    authorRole: row.author_role,
    authorName:
      resolveCustomDisplayName(row.author_name) ?? (row.author_role === "owner" ? "作者" : "审阅人"),
    body: row.body,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toItemView(
  row: ItemDbRow,
  repliesByItem: Map<string, ReviewReplyView[]>,
  fallbackName: string,
): ReviewItemView {
  const { thumbnail, thumbnailVersion, ...anchorPayload } = row.anchor_payload;
  const anchor = sanitizeReviewAnchor(row.anchor_type, anchorPayload);
  if (!anchor) throw new Error("invalid stored review anchor");
  return {
    id: row.id,
    reviewId: row.review_id,
    pinNumber: row.pin_number,
    changes: row.changes,
    ...anchor,
    ...(thumbnail
      ? {
          preview: {
            url: thumbnail,
            version: thumbnailVersion ?? row.version_number,
          },
        }
      : {}),
    category: row.category,
    body: row.body,
    resolution: row.resolution,
    resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
    versionNumber: row.version_number,
    snapshotId: row.snapshot_id,
    createdByRole: row.created_by_role,
    createdByName:
      resolveCustomDisplayName(row.created_by_name) ??
      (fallbackName || (row.created_by_role === "owner" ? "作者" : "审阅人")),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    replies: repliesByItem.get(row.id) ?? [],
  };
}

async function loadRepliesForItems(
  client: PoolClient,
  itemIds: string[],
): Promise<Map<string, ReviewReplyView[]>> {
  const map = new Map<string, ReviewReplyView[]>();
  if (itemIds.length === 0) return map;
  const res = await client.query<ReplyDbRow>(
    `SELECT * FROM report_review_replies
      WHERE item_id = ANY($1::text[])
      ORDER BY created_at ASC`,
    [itemIds],
  );
  for (const row of res.rows) {
    const list = map.get(row.item_id);
    const view = toReplyView(row);
    if (list) list.push(view);
    else map.set(row.item_id, [view]);
  }
  return map;
}

function validateCategory(value: unknown): ReviewCategory {
  if (value === undefined || value === null || value === "") return "suggestion";
  if (typeof value === "string" && VALID_CATEGORIES.has(value as ReviewCategory)) {
    return value as ReviewCategory;
  }
  throw new ReviewError("INVALID_CATEGORY");
}

function validateBodyForAnchor(anchorType: ReviewAnchorType, rawBody: unknown): string {
  const body = cleanText(rawBody);
  if (body.length > 2000) {
    throw new ReviewError("INVALID_BODY");
  }
  // 图形标注（方框/圆圈/箭头/画笔/图钉）允许纯视觉标记留空文字；文本/章节/整篇需填写说明。
  if (anchorType !== "annotation_shape" && body.length === 0) {
    throw new ReviewError("BODY_REQUIRED");
  }
  return body;
}

/** 列出当前汇报的所有可见审阅记录（加密记录仅返回元信息）。 */
export async function listReportReviews(
  ctx: AuthorizedReviewContext,
  getCookie: CookieLookup,
): Promise<ReviewSummaryView[]> {
  const res = await db.query<ReviewDbRow>(
    `SELECT r.*,
            COUNT(i.id)::int AS item_count,
            COUNT(i.id) FILTER (WHERE i.resolution = 'open')::int AS open_count,
            COUNT(i.id) FILTER (WHERE i.resolution = 'resolved')::int AS resolved_count
       FROM report_reviews r
       LEFT JOIN report_review_items i ON i.review_id = r.id
      WHERE r.report_id = $1
        AND ($2::boolean OR r.owner_only = FALSE)
      GROUP BY r.id
      ORDER BY r.updated_at DESC, r.created_at DESC`,
    [ctx.reportId, ctx.isOwner],
  );
  return res.rows.map((row) => toSummaryView(row, isUnlockedForRow(row, ctx.isOwner, getCookie)));
}

/** 按固定顺序锁定可见记录，再核对解锁凭据。只读取待处理项，回复供全文过滤使用。 */
export async function listPendingReviews(ctx: AuthorizedReviewContext, getCookie: CookieLookup) {
  return withTransaction(async (client) => {
    await lockReport(client, ctx);
    const { rows } = await client.query<
      Pick<
        ReviewDbRow,
        "id" | "review_code" | "title" | "password_hash" | "access_epoch" | "locked_at" | "created_at"
      >
    >(
      `SELECT id,review_code,title,password_hash,access_epoch,locked_at,created_at
         FROM report_reviews WHERE report_id=$1 AND ($2 OR NOT owner_only)
         ORDER BY updated_at DESC, created_at DESC, id FOR SHARE`,
      [ctx.reportId, ctx.isOwner],
    );
    const visible = rows.filter((row) => isUnlockedForRow(row, ctx.isOwner, getCookie));
    if (!visible.length) return [];
    const { rows: items } = await client.query<ItemDbRow>(
      `SELECT id, review_id, pin_number, anchor_type,
              anchor_payload - 'thumbnail' - 'thumbnailVersion' - 'previousAnchor' AS anchor_payload,
              category, body, resolution, resolved_at, version_number, snapshot_id,
              created_by_role, created_by_name, created_at, updated_at
         FROM report_review_items WHERE review_id=ANY($1::text[]) AND resolution='open'
         ORDER BY pin_number`,
      [visible.map((row) => row.id)],
    );
    const replies = await loadRepliesForItems(
      client,
      items.map((item) => item.id),
    );
    const grouped = Map.groupBy(items, (item) => item.review_id);
    return visible.flatMap<PendingReview>((row) => {
      const open = grouped.get(row.id);
      if (!open) return [];
      return [
        {
          id: row.id,
          code: row.review_code,
          title: row.title,
          createdAt: row.created_at.toISOString(),
          locked: !!row.locked_at,
          reportVersionNumber: ctx.versionNumber,
          items: open.map((item) => toItemView(item, replies, row.title)),
        },
      ];
    });
  });
}

/** 供工作台卡片展示每份汇报待处理批注数（按用户聚合单次查询）。 */
export async function getOpenReviewCountsByUser(userId: string): Promise<Map<string, number>> {
  const res = await db.query<{ slug: string; open_count: string }>(
    `SELECT rep.slug, COUNT(i.id)::text AS open_count
       FROM reports rep
       JOIN report_reviews rev ON rev.report_id = rep.id
       JOIN report_review_items i ON i.review_id = rev.id
      WHERE rep.user_id = $1
        AND i.resolution = 'open'
      GROUP BY rep.slug`,
    [userId],
  );
  return new Map(res.rows.map((row) => [row.slug, Number(row.open_count)]));
}

/** 供分享面板公开页批量统计每份汇报可见审阅的待处理批注数（非作者自动排除仅自己可见记录）。 */
export async function getOpenReviewCountsForReports(
  reportIds: readonly string[],
  options: { includeOwnerOnly: boolean },
): Promise<Map<string, number>> {
  const uniqueIds = Array.from(new Set(reportIds.filter(Boolean)));
  if (uniqueIds.length === 0) return new Map();
  const res = await db.query<{ report_id: string; open_count: string }>(
    `SELECT rev.report_id, COUNT(i.id)::text AS open_count
       FROM report_reviews rev
       JOIN report_review_items i ON i.review_id = rev.id
      WHERE rev.report_id = ANY($1::text[])
        AND ($2::boolean OR rev.owner_only = FALSE)
        AND i.resolution = 'open'
      GROUP BY rev.report_id`,
    [uniqueIds, options.includeOwnerOnly],
  );
  return new Map(res.rows.map((row) => [row.report_id, Number(row.open_count)]));
}

/** 按汇报、审阅的固定顺序加锁。读详情持共享锁，所有写入持排他行锁。 */
async function lockReport(client: PoolClient, ctx: AuthorizedReviewContext, creating = false) {
  const result = await client.query(
    `SELECT id FROM reports WHERE id = $1 AND snapshot_id = $2 AND version_number = $3
     ${creating ? "FOR UPDATE" : "FOR SHARE"}`,
    [ctx.reportId, ctx.snapshotId, ctx.versionNumber],
  );
  if (!result.rowCount) throw new ReviewError("REPORT_CHANGED");
}

async function findReviewRowByCode(
  ctx: AuthorizedReviewContext,
  code: string,
  client: Pick<PoolClient, "query"> = db,
  lock: "FOR UPDATE" | "FOR SHARE" | "" = "",
): Promise<ReviewDbRow> {
  if (!isValidReviewCode(code)) throw new ReviewError("REVIEW_NOT_FOUND");
  const res = await client.query<ReviewDbRow>(
    `SELECT * FROM report_reviews
      WHERE report_id = $1 AND review_code = $2 AND ($3::boolean OR owner_only = FALSE)
      ${lock}`,
    [ctx.reportId, code, ctx.isOwner],
  );
  if (!res.rows[0]) throw new ReviewError("REVIEW_NOT_FOUND");
  return res.rows[0];
}

function withReviewWrite<T>(
  ctx: AuthorizedReviewContext,
  code: string,
  getCookie: CookieLookup,
  run: (client: PoolClient, review: ReviewDbRow) => Promise<T>,
): Promise<T> {
  return withTransaction(async (client) => {
    await lockReport(client, ctx);
    const review = await findReviewRowByCode(ctx, code, client, "FOR UPDATE");
    if (!isUnlockedForRow(review, ctx.isOwner, getCookie)) {
      throw new ReviewError("REVIEW_PASSCODE_REQUIRED");
    }
    return run(client, review);
  });
}

/** 获取审阅记录的解锁元数据（用于 4 位密码校验接口）。 */
export async function getReviewForUnlock(
  ctx: AuthorizedReviewContext,
  code: string,
): Promise<{
  id: string;
  code: string;
  passwordHash: string | null;
  accessEpoch: number;
}> {
  const row = await findReviewRowByCode(ctx, code);
  return {
    id: row.id,
    code: row.review_code,
    passwordHash: row.password_hash,
    accessEpoch: row.access_epoch,
  };
}

/** 获取单条审阅记录详情；若未解锁且非作者，返回 locked 元信息供前端渲染解锁框。 */
export async function getReviewDetail(
  ctx: AuthorizedReviewContext,
  code: string,
  getCookie: CookieLookup,
): Promise<
  { status: "ok"; review: ReviewDetailView } | { status: "locked"; review: ReviewSummaryView }
> {
  return withTransaction(async (client) => {
    await lockReport(client, ctx);
    const row = await findReviewRowByCode(ctx, code, client, "FOR SHARE");
    if (!isUnlockedForRow(row, ctx.isOwner, getCookie)) {
      const counts = await client.query<
        Pick<ReviewDbRow, "item_count" | "open_count" | "resolved_count">
      >(
        `SELECT COUNT(*)::int AS item_count,
                COUNT(*) FILTER (WHERE resolution = 'open')::int AS open_count,
                COUNT(*) FILTER (WHERE resolution = 'resolved')::int AS resolved_count
           FROM report_review_items WHERE review_id = $1`,
        [row.id],
      );
      return { status: "locked" as const, review: toSummaryView({ ...row, ...counts.rows[0] }, false) };
    }
    return { status: "ok" as const, review: await loadDetail(client, ctx, row) };
  });
}

function toDetail(
  ctx: AuthorizedReviewContext,
  row: ReviewDbRow,
  items: ReviewItemView[],
): ReviewDetailView {
  return {
    ...toSummaryView(row, true),
    itemCount: items.length,
    openCount: items.filter((item) => item.resolution === "open").length,
    resolvedCount: items.filter((item) => item.resolution === "resolved").length,
    summary: row.summary,
    reportVersionNumber: ctx.versionNumber,
    items,
  };
}

async function loadDetail(client: PoolClient, ctx: AuthorizedReviewContext, row: ReviewDbRow) {
  const items = await client.query<ItemDbRow>(
    "SELECT * FROM report_review_items WHERE review_id = $1 ORDER BY pin_number ASC",
    [row.id],
  );
  const replies = await loadRepliesForItems(
    client,
    items.rows.map((item) => item.id),
  );
  return toDetail(
    ctx,
    row,
    items.rows.map((item) => toItemView(item, replies, row.title)),
  );
}

type ItemInput = {
  anchorType: unknown;
  anchorPayload: unknown;
  category?: unknown;
  body?: unknown;
};

function parseItem(input: ItemInput) {
  const anchor = sanitizeReviewAnchor(input.anchorType, input.anchorPayload);
  if (!anchor) throw new ReviewError("INVALID_ANCHOR");
  return {
    anchor,
    category: validateCategory(input.category),
    body: validateBodyForAnchor(anchor.anchorType, input.body),
  };
}

/** 首条与追加批注共用相同的校验和写入契约，编号由持锁的调用方分配。 */
async function insertItem(
  client: PoolClient,
  ctx: AuthorizedReviewContext,
  review: ReviewDbRow,
  pin: number,
  { anchor, category, body }: ReturnType<typeof parseItem>,
) {
  const { rows } = await client.query<ItemDbRow>(
    `INSERT INTO report_review_items (
       id, review_id, pin_number, anchor_type, anchor_payload,
       category, body, resolution, version_number, snapshot_id,
       created_by_role, created_by_name
     ) VALUES (
       $1, $2, $3, $4, $5::jsonb,
       $6, $7, 'open', $8, $9,
       $10, $11
     ) RETURNING *`,
    [
      newId(),
      review.id,
      pin,
      anchor.anchorType,
      JSON.stringify(anchor.anchorPayload),
      category,
      body,
      ctx.versionNumber,
      ctx.snapshotId,
      ctx.isOwner ? "owner" : "reviewer",
      review.title,
    ],
  );
  return toItemView(rows[0], new Map(), review.title);
}

type CreateReviewInput = {
  title?: unknown;
  passcode?: unknown;
  ownerOnly?: boolean;
  summary?: unknown;
  verdict?: unknown;
  initialItem?: ItemInput;
};

/** 在同一事务内创建审阅与首条批注，返回签发解锁凭据所需的授权版本。 */
export async function createReview(
  ctx: AuthorizedReviewContext,
  input: CreateReviewInput,
  operationId: string,
): Promise<{
  review: ReviewDetailView;
  accessEpoch: number;
  hasPassword: boolean;
}> {
  const ownerOnly = input.ownerOnly ?? false;
  if (ownerOnly && !ctx.isOwner) {
    throw new ReviewError("OWNER_ONLY_FORBIDDEN");
  }

  const title = cleanText(input.title);
  if (!title || title.length > 40) throw new ReviewError("INVALID_TITLE");
  let passcode: string | null = null;
  if (input.passcode !== undefined && input.passcode !== null && input.passcode !== "") {
    passcode = normalizeReviewPasscode(input.passcode);
    if (!passcode) throw new ReviewError("INVALID_PASSCODE_FORMAT");
  }

  const summary = cleanText(input.summary);
  if (summary.length > 2000) {
    throw new ReviewError("INVALID_SUMMARY");
  }

  const verdict: ReviewVerdict =
    input.verdict === undefined || input.verdict === null || input.verdict === ""
      ? "none"
      : VALID_VERDICTS.has(input.verdict as ReviewVerdict)
        ? (input.verdict as ReviewVerdict)
        : (() => {
            throw new ReviewError("INVALID_VERDICT");
          })();

  const parsedInitial = input.initialItem ? parseItem(input.initialItem) : null;
  const passwordHash = passcode ? await hashSharePassword(passcode) : null;

  return withTransaction(async (client) => {
    await lockReport(client, ctx, true);
    const op = await reviewOperation(client, ctx, operationId, ["review"], {
      title,
      summary,
      ownerOnly,
      verdict,
      passcode,
      initialItem: parsedInitial,
    });
    if (op.previous) {
      // 短码可以在删除后重新分配。回执必须始终绑定原审阅的不可变主键。
      const {
        rows: [row],
      } = await client.query<ReviewDbRow>(
        `SELECT * FROM report_reviews WHERE report_id = $1 AND id = $2
          AND ($3::boolean OR NOT owner_only) FOR SHARE`,
        [ctx.reportId, op.previous, ctx.isOwner],
      );
      if (!row) throw new ReviewError("REVIEW_NOT_FOUND");
      if (row.access_epoch !== 0) throw new ReviewError("OPERATION_CONFLICT");
      return {
        review: await loadDetail(client, ctx, row),
        accessEpoch: row.access_epoch,
        hasPassword: !!row.password_hash,
      };
    }
    const countRes = await client.query<{ total: string }>(
      "SELECT COUNT(*)::text AS total FROM report_reviews WHERE report_id = $1",
      [ctx.reportId],
    );
    const total = Number(countRes.rows[0]?.total ?? 0);
    if (total >= MAX_REVIEWS_PER_REPORT) {
      throw new ReviewError("REVIEW_LIMIT_REACHED", {
        max: MAX_REVIEWS_PER_REPORT,
      });
    }

    let reviewRow: ReviewDbRow | null = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const id = newId();
      const code = generateShareToken();
      const ins = await client.query<ReviewDbRow>(
        `INSERT INTO report_reviews (
           id, report_id, review_code, title, summary, verdict,
           source_kind, source_id, version_number, snapshot_id,
           password_hash, access_epoch, owner_only,
           created_by_user_id, next_pin_number
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10,
           $11, 0, $12,
           $13, $14
         )
         ON CONFLICT (review_code) DO NOTHING RETURNING *`,
        [
          id,
          ctx.reportId,
          code,
          title,
          summary,
          verdict,
          ctx.sourceKind,
          ctx.sourceId,
          ctx.versionNumber,
          ctx.snapshotId,
          passwordHash,
          ownerOnly,
          ctx.isOwner ? ctx.reportOwnerId : null,
          parsedInitial ? 2 : 1,
        ],
      );
      if (ins.rows[0]) {
        reviewRow = ins.rows[0];
        break;
      }
    }
    if (!reviewRow) throw new Error("review code generation exhausted");

    const row = reviewRow;
    await op.record(row.id);
    const items = parsedInitial ? [await insertItem(client, ctx, row, 1, parsedInitial)] : [];
    return {
      review: toDetail(ctx, row, items),
      accessEpoch: row.access_epoch,
      hasPassword: Boolean(row.password_hash),
    };
  });
}

type UpdateReviewInput = {
  title?: unknown;
  summary?: unknown;
  verdict?: unknown;
  /** null 表示移除密码；4 位字母数字表示开启或更换密码；undefined 表示不修改密码。 */
  passcode?: string | null;
  locked?: boolean;
  ownerOnly?: boolean;
};

/** 更新审阅记录的标题、总评、结论、4 位密码保护或归档锁定状态。 */
export async function updateReview(
  ctx: AuthorizedReviewContext,
  code: string,
  input: UpdateReviewInput,
  getCookie: CookieLookup,
): Promise<{
  review: ReviewDetailView;
  passcodeChanged: boolean;
  hasPassword: boolean;
  accessEpoch: number;
}> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };

  if (input.title !== undefined) {
    const title = cleanText(input.title);
    if (title.length < 1 || title.length > 40) {
      throw new ReviewError("INVALID_TITLE");
    }
    add("title", title);
  }
  if (input.summary !== undefined) {
    const summary = cleanText(input.summary);
    if (summary.length > 2000) {
      throw new ReviewError("INVALID_SUMMARY");
    }
    add("summary", summary);
  }
  if (input.verdict !== undefined) {
    if (typeof input.verdict !== "string" || !VALID_VERDICTS.has(input.verdict as ReviewVerdict)) {
      throw new ReviewError("INVALID_VERDICT");
    }
    add("verdict", input.verdict);
  }
  if (input.locked !== undefined) {
    add("locked_at", input.locked ? new Date() : null);
  }
  if (input.ownerOnly !== undefined) {
    if (!ctx.isOwner) {
      throw new ReviewError("OWNER_ONLY_FORBIDDEN");
    }
    add("owner_only", input.ownerOnly ?? false);
  }

  const passcodeChanged = input.passcode !== undefined;
  if (passcodeChanged) {
    let hash: string | null = null;
    if (input.passcode !== null && input.passcode !== "") {
      const normalized = normalizeReviewPasscode(input.passcode);
      if (!normalized) throw new ReviewError("INVALID_PASSCODE_FORMAT");
      hash = await hashSharePassword(normalized);
    }
    add("password_hash", hash);
    sets.push("access_epoch = access_epoch + 1");
  }

  return withReviewWrite(ctx, code, getCookie, async (client, row) => {
    let current = row;
    if (sets.length) {
      params.push(row.id);
      const updated = await client.query<ReviewDbRow>(
        `UPDATE report_reviews SET ${sets.join(", ")}, updated_at = clock_timestamp()
         WHERE id = $${params.length} RETURNING *`,
        params,
      );
      current = updated.rows[0];
    }
    return {
      review: await loadDetail(client, ctx, current),
      passcodeChanged,
      hasPassword: Boolean(current.password_hash),
      accessEpoch: current.access_epoch,
    };
  });
}

/** 删除整条审阅记录（级联删除其全部批注与回复）。 */
export async function deleteReview(
  ctx: AuthorizedReviewContext,
  code: string,
  getCookie: CookieLookup,
): Promise<void> {
  await withReviewWrite(ctx, code, getCookie, async (client, row) => {
    await client.query("DELETE FROM report_reviews WHERE id = $1", [row.id]);
  });
}

/** 向审阅记录追加一条批注（事务内分配单调递增 pin_number）。 */
export async function createReviewItem(
  ctx: AuthorizedReviewContext,
  code: string,
  input: ItemInput,
  getCookie: CookieLookup,
  operationId: string,
): Promise<ReviewItemView> {
  const item = parseItem(input);
  return withReviewWrite(ctx, code, getCookie, async (client, review) => {
    const op = await reviewOperation(client, ctx, operationId, ["item", review.id], item);
    if (op.previous) {
      const {
        rows: [row],
      } = await client.query<ItemDbRow>(
        "SELECT * FROM report_review_items WHERE id=$1 AND review_id=$2",
        [op.previous, review.id],
      );
      if (!row) throw new ReviewError("ITEM_NOT_FOUND");
      return toItemView(row, await loadRepliesForItems(client, [row.id]), review.title);
    }
    if (review.locked_at) throw new ReviewError("REVIEW_LOCKED");

    const cnt = await client.query<{ total: string }>(
      "SELECT COUNT(*)::text AS total FROM report_review_items WHERE review_id = $1",
      [review.id],
    );
    if (Number(cnt.rows[0]?.total ?? 0) >= MAX_ITEMS_PER_REVIEW) {
      throw new ReviewError("ITEM_LIMIT_REACHED", {
        max: MAX_ITEMS_PER_REVIEW,
      });
    }

    const pinNumber = review.next_pin_number;
    const inserted = await insertItem(client, ctx, review, pinNumber, item);
    await client.query(
      `UPDATE report_reviews
          SET next_pin_number = $2, updated_at = clock_timestamp()
        WHERE id = $1`,
      [review.id, pinNumber + 1],
    );

    await op.record(inserted.id);
    return inserted;
  });
}

/** 更新单条批注的正文、类型、处理状态、拖拽图形位置或重标定锚点。 */
export async function updateReviewItem(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  input: {
    body?: unknown;
    category?: unknown;
    resolution?: unknown;
    anchorType?: unknown;
    anchorPayload?: unknown;
    reanchor?: unknown;
    undoReanchor?: unknown;
    expectedUpdate: string;
  },
  getCookie: CookieLookup,
): Promise<ReviewItemView> {
  return withReviewWrite(ctx, code, getCookie, async (client, review) => {
    const existingRes = await client.query<ItemDbRow>(
      `SELECT * FROM report_review_items WHERE id = $1 AND review_id = $2 LIMIT 1`,
      [itemId, review.id],
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new ReviewError("ITEM_NOT_FOUND");

    const isOnlyResolution =
      input.undoReanchor === undefined &&
      input.resolution !== undefined &&
      input.body === undefined &&
      input.category === undefined &&
      input.anchorType === undefined &&
      input.anchorPayload === undefined;
    // 归档锁定后外部不可改写正文与图形，但作者仍可调整处理状态。
    if (review.locked_at && !(ctx.isOwner && isOnlyResolution)) {
      throw new ReviewError("REVIEW_LOCKED");
    }

    if (input.expectedUpdate !== existing.updated_at.toISOString()) {
      throw new ReviewError("ITEM_CHANGED");
    }
    const sets: string[] = [];
    const actions: ReviewChange["actions"] = [];
    const params: unknown[] = [existing.id];
    const add = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    let finalType = existing.anchor_type;
    if (input.category !== undefined) {
      const category = validateCategory(input.category);
      if (category !== existing.category) {
        add("category", category);
        actions.push("category");
      }
    }
    // 截图记录初次标注的现场，移动或重标时沿用原图和原版本。
    const attachment = existing.anchor_payload.thumbnail
      ? {
          thumbnail: existing.anchor_payload.thumbnail,
          thumbnailVersion: existing.anchor_payload.thumbnailVersion ?? existing.version_number,
        }
      : {};
    if (input.undoReanchor === true) {
      // 只允许恢复服务端保存的上一处定位，客户端不能指定历史版本号。
      const previous = existing.anchor_payload.previousAnchor;
      if (!previous || !input.expectedUpdate || previous.expires < Date.now())
        throw new ReviewError("ITEM_CHANGED");
      actions.push("undo");
      finalType = previous.type;
      add("anchor_type", finalType);
      add("anchor_payload", JSON.stringify({ ...previous.payload, ...attachment }));
      add("snapshot_id", previous.snapshot);
      add("version_number", previous.version);
    } else if (input.anchorPayload !== undefined) {
      const nextType = input.anchorType !== undefined ? input.anchorType : existing.anchor_type;
      const cleanAnchor = sanitizeReviewAnchor(nextType, input.anchorPayload);
      if (!cleanAnchor) throw new ReviewError("INVALID_ANCHOR");
      finalType = cleanAnchor.anchorType;
      if (finalType !== existing.anchor_type) {
        add("anchor_type", cleanAnchor.anchorType);
      }
      const stored: Record<string, unknown> = { ...cleanAnchor.anchorPayload };
      delete stored.thumbnail;
      Object.assign(stored, attachment);
      if (input.reanchor === true) {
        const payload = { ...existing.anchor_payload };
        delete payload.previousAnchor;
        delete payload.thumbnail;
        delete payload.thumbnailVersion;
        stored.previousAnchor = {
          type: existing.anchor_type,
          payload,
          snapshot: existing.snapshot_id,
          version: existing.version_number,
          expires: Date.now() + 30000,
        };
      }
      actions.push(input.reanchor === true ? "reanchor" : "move");
      params.push(JSON.stringify(stored));
      sets.push(`anchor_payload = $${params.length}::jsonb`);
      if (input.reanchor === true) {
        add("version_number", ctx.versionNumber);
        add("snapshot_id", ctx.snapshotId);
      }
    }
    // 纯图形允许空正文。重标或撤销时即使未传正文，也须校验最终组合。
    if (input.body !== undefined || finalType !== existing.anchor_type) {
      const body = validateBodyForAnchor(
        finalType,
        input.body === undefined ? existing.body : input.body,
      );
      if (body !== existing.body) {
        add("body", body);
        actions.push("edit");
      }
    }
    if (input.resolution !== undefined) {
      if (
        typeof input.resolution !== "string" ||
        !VALID_RESOLUTIONS.has(input.resolution as ReviewResolution)
      ) {
        throw new ReviewError("INVALID_RESOLUTION");
      }
      if (input.resolution !== existing.resolution) {
        actions.push(input.resolution as ReviewResolution);
        add("resolution", input.resolution);
        add("resolved_at", input.resolution === "open" ? null : new Date());
      }
    }

    if (sets.length > 0) {
      // 变更与写入共用并发校验，只记动作，不保留旧正文、截图或定位数据。
      params.push(JSON.stringify({ role: ctx.isOwner ? "owner" : "reviewer", actions }));
      sets.push(
        `changes = changes || jsonb_build_array($${params.length}::jsonb || jsonb_build_object('at', NOW()))`,
      );
      // 浏览器使用毫秒精度，连续修改也必须获得不同的并发校验值。
      sets.push("updated_at = GREATEST(clock_timestamp(), updated_at + INTERVAL '1 millisecond')");
      const updated = await client.query<ItemDbRow>(
        `UPDATE report_review_items SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
        params,
      );
      if (!updated.rows.length) throw new ReviewError("ITEM_CHANGED");
      await client.query("UPDATE report_reviews SET updated_at = clock_timestamp() WHERE id = $1", [
        review.id,
      ]);
      return toItemView(
        updated.rows[0],
        await loadRepliesForItems(client, [existing.id]),
        review.title,
      );
    }
    return toItemView(existing, await loadRepliesForItems(client, [existing.id]), review.title);
  });
}

/** 删除单条批注。 */
export async function deleteReviewItem(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  getCookie: CookieLookup,
): Promise<void> {
  return withReviewWrite(ctx, code, getCookie, async (client, review) => {
    if (review.locked_at && !ctx.isOwner) {
      throw new ReviewError("REVIEW_LOCKED");
    }
    const del = await client.query("DELETE FROM report_review_items WHERE id = $1 AND review_id = $2", [
      itemId,
      review.id,
    ]);
    if (del.rowCount === 0) {
      throw new ReviewError("ITEM_NOT_FOUND");
    }
    await client.query("UPDATE report_reviews SET updated_at = clock_timestamp() WHERE id = $1", [
      review.id,
    ]);
  });
}

/** 在批注下新增一条回复（作者与审阅者均可多轮对话）。 */
export async function createReviewReply(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  input: { body: unknown; authorName?: unknown },
  getCookie: CookieLookup,
  operationId: string,
): Promise<ReviewReplyView> {
  const body = cleanText(input.body);
  if (body.length === 0) throw new ReviewError("BODY_REQUIRED");
  if (body.length > 2000) throw new ReviewError("INVALID_BODY");

  return withReviewWrite(ctx, code, getCookie, async (client, review) => {
    if (review.locked_at && !ctx.isOwner) {
      throw new ReviewError("REVIEW_LOCKED");
    }

    const rawAuthor = ctx.isOwner ? "" : cleanText(input.authorName).slice(0, 40);
    const op = await reviewOperation(client, ctx, operationId, ["reply", review.id, itemId], {
      body,
      rawAuthor,
    });
    if (op.previous) {
      const {
        rows: [row],
      } = await client.query<ReplyDbRow>(
        "SELECT * FROM report_review_replies WHERE id=$1 AND item_id=$2",
        [op.previous, itemId],
      );
      if (!row) throw new ReviewError("REPLY_NOT_FOUND");
      return toReplyView(row);
    }
    const itemCheck = await client.query<{ id: string }>(
      "SELECT id FROM report_review_items WHERE id = $1 AND review_id = $2 LIMIT 1",
      [itemId, review.id],
    );
    if (!itemCheck.rows[0]) {
      throw new ReviewError("ITEM_NOT_FOUND");
    }

    const cnt = await client.query<{ total: string }>(
      "SELECT COUNT(*)::text AS total FROM report_review_replies WHERE item_id = $1",
      [itemId],
    );
    if (Number(cnt.rows[0]?.total ?? 0) >= MAX_REPLIES_PER_ITEM) {
      throw new ReviewError("REPLY_LIMIT_REACHED", {
        max: MAX_REPLIES_PER_ITEM,
      });
    }

    const authorName = ctx.isOwner ? ctx.ownerDisplayName : (rawAuthor || review.title).slice(0, 40);

    const ins = await client.query<ReplyDbRow>(
      `INSERT INTO report_review_replies (id, item_id, author_role, author_name, body)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [newId(), itemId, ctx.isOwner ? "owner" : "reviewer", authorName, body],
    );
    await client.query("UPDATE report_reviews SET updated_at = clock_timestamp() WHERE id = $1", [
      review.id,
    ]);
    await op.record(ins.rows[0].id);
    return toReplyView(ins.rows[0]);
  });
}

/** 删除一条回复。 */
export async function deleteReviewReply(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  replyId: string,
  getCookie: CookieLookup,
): Promise<void> {
  return withReviewWrite(ctx, code, getCookie, async (client, review) => {
    if (review.locked_at && !ctx.isOwner) {
      throw new ReviewError("REVIEW_LOCKED");
    }
    const del = await client.query(
      `DELETE FROM report_review_replies rep
        USING report_review_items i
        WHERE rep.id = $1
          AND rep.item_id = $2
          AND i.id = rep.item_id
          AND i.review_id = $3`,
      [replyId, itemId, review.id],
    );
    if (del.rowCount === 0) {
      throw new ReviewError("REPLY_NOT_FOUND");
    }
    await client.query("UPDATE report_reviews SET updated_at = clock_timestamp() WHERE id = $1", [
      review.id,
    ]);
  });
}
