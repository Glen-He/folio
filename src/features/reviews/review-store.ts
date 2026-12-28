import { randomBytes } from "node:crypto";
import { db } from "@/infrastructure/database/client";
import {
  sanitizeReviewAnchor,
  sanitizeReviewColor,
  REVIEW_MARK_COLORS,
  type ReviewMarkColor,
  type ProposedReviewAnchor,
  type ReviewAnchorPayload,
  type ReviewAnchorType,
} from "@/features/reports/viewer/report-review-protocol";
import { generateShareToken } from "@/features/sharing/report-share";
import {
  hashReviewPasscode,
  isValidReviewCode,
  normalizeReviewPasscode,
  reviewUnlockCookieName,
  verifyReviewUnlockProof,
  type AuthorizedReviewContext,
} from "./review-access";
import { ReviewError } from "./review-errors";
import type {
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

export const MAX_REVIEWS_PER_REPORT = 30;
export const MAX_ITEMS_PER_REVIEW = 100;
export const MAX_REPLIES_PER_ITEM = 50;

const VALID_CATEGORIES = new Set<ReviewCategory>([
  "question",
  "suggestion",
  "decision",
  "note",
]);

const VALID_RESOLUTIONS = new Set<ReviewResolution>([
  "open",
  "resolved",
  "wontfix",
]);

const VALID_VERDICTS = new Set<ReviewVerdict>([
  "none",
  "approved",
  "changes_requested",
  "commented",
]);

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
  changes: ReviewChange[];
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
  row: Pick<
    ReviewDbRow,
    "id" | "review_code" | "password_hash" | "access_epoch"
  >,
  isOwner: boolean,
  getCookie: CookieLookup,
): boolean {
  if (isOwner || !row.password_hash) return true;
  const proof = getCookie(reviewUnlockCookieName(row.review_code));
  return verifyReviewUnlockProof(row.id, row.access_epoch, proof);
}

function toSummaryView(
  row: ReviewDbRow,
  isOwner: boolean,
  getCookie: CookieLookup,
): ReviewSummaryView {
  return {
    id: row.id,
    code: row.review_code,
    title: row.title,
    verdict: row.verdict,
    sourceKind: row.source_kind,
    versionNumber: row.version_number,
    snapshotId: row.snapshot_id,
    hasPassword: Boolean(row.password_hash),
    unlocked: isUnlockedForRow(row, isOwner, getCookie),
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

const AUTO_GENERATED_NAME_RE =
  /^user_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeDisplayName(name: string, fallback: string): string {
  const trimmed = name.trim();
  if (!trimmed || AUTO_GENERATED_NAME_RE.test(trimmed)) return fallback;
  return trimmed;
}

function toReplyView(row: ReplyDbRow): ReviewReplyView {
  return {
    id: row.id,
    itemId: row.item_id,
    authorRole: row.author_role,
    authorName: sanitizeDisplayName(
      row.author_name,
      row.author_role === "owner" ? "作者" : "审阅人",
    ),
    body: row.body,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/** 已保存的自定义颜色按相近色归入现有色板，原记录保持不动。 */
function storedMarkColor(value: string): ReviewMarkColor {
  // 曾保存的赭黄和栗棕归入最接近的暖色，旧记录全部迁移后可移除。
  if (value === "ochre") return "warning";
  if (value === "brown") return "danger";
  if (!/^#[a-f0-9]{6}$/i.test(value)) return sanitizeReviewColor(value);
  const channels = (hex: string) =>
    [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  const rgb = channels(value);
  const distance = (key: ReviewMarkColor) =>
    channels(REVIEW_MARK_COLORS[key]).reduce(
      (sum, channel, i) => sum + (channel - rgb[i]) ** 2,
      0,
    );
  const keys = Object.keys(REVIEW_MARK_COLORS) as ReviewMarkColor[];
  return keys.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
}

function toItemView(
  row: ItemDbRow,
  repliesByItem: Map<string, ReviewReplyView[]>,
  fallbackName?: string,
): ReviewItemView {
  const { thumbnail, thumbnailVersion, ...anchorPayload } = row.anchor_payload;
  delete anchorPayload.previousAnchor;
  if ("color" in anchorPayload) {
    anchorPayload.color = storedMarkColor(anchorPayload.color);
  }
  return {
    id: row.id,
    reviewId: row.review_id,
    pinNumber: row.pin_number,
    changes: row.changes,
    anchorType: row.anchor_type,
    anchorPayload,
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
    createdByName: sanitizeDisplayName(
      row.created_by_name,
      fallbackName || (row.created_by_role === "owner" ? "作者" : "审阅人"),
    ),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    replies: repliesByItem.get(row.id) ?? [],
  };
}

async function loadRepliesForItems(
  itemIds: string[],
): Promise<Map<string, ReviewReplyView[]>> {
  const map = new Map<string, ReviewReplyView[]>();
  if (itemIds.length === 0) return map;
  const res = await db.query<ReplyDbRow>(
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
  if (value === undefined || value === null || value === "")
    return "suggestion";
  if (
    typeof value === "string" &&
    VALID_CATEGORIES.has(value as ReviewCategory)
  ) {
    return value as ReviewCategory;
  }
  throw new ReviewError("INVALID_CATEGORY");
}

function validateBodyForAnchor(
  anchorType: ReviewAnchorType,
  rawBody: unknown,
): string {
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
  return res.rows.map((row) => toSummaryView(row, ctx.isOwner, getCookie));
}

/** 供工作台卡片展示每份汇报待处理批注数（按用户聚合单次查询）。 */
export async function getOpenReviewCountsByUser(
  userId: string,
): Promise<Map<string, number>> {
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

async function findReviewRowByCode(
  ctx: AuthorizedReviewContext,
  code: string,
): Promise<ReviewDbRow> {
  if (!isValidReviewCode(code)) {
    throw new ReviewError("REVIEW_NOT_FOUND");
  }
  const res = await db.query<ReviewDbRow>(
    `SELECT r.*,
            COUNT(i.id)::int AS item_count,
            COUNT(i.id) FILTER (WHERE i.resolution = 'open')::int AS open_count,
            COUNT(i.id) FILTER (WHERE i.resolution = 'resolved')::int AS resolved_count
       FROM report_reviews r
       LEFT JOIN report_review_items i ON i.review_id = r.id
      WHERE r.report_id = $1
        AND r.review_code = $2
        AND ($3::boolean OR r.owner_only = FALSE)
      GROUP BY r.id
      LIMIT 1`,
    [ctx.reportId, code, ctx.isOwner],
  );
  const row = res.rows[0];
  if (!row) {
    throw new ReviewError("REVIEW_NOT_FOUND");
  }
  return row;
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
  | { status: "ok"; review: ReviewDetailView }
  | { status: "locked"; review: ReviewSummaryView }
> {
  const row = await findReviewRowByCode(ctx, code);
  const summary = toSummaryView(row, ctx.isOwner, getCookie);
  if (!summary.unlocked) {
    return { status: "locked", review: summary };
  }
  const itemsRes = await db.query<ItemDbRow>(
    `SELECT * FROM report_review_items
      WHERE review_id = $1
      ORDER BY pin_number ASC`,
    [row.id],
  );
  const repliesByItem = await loadRepliesForItems(
    itemsRes.rows.map((item) => item.id),
  );
  return {
    status: "ok",
    review: {
      ...summary,
      summary: row.summary,
      reportVersionNumber: ctx.versionNumber,
      items: itemsRes.rows.map((item) =>
        toItemView(item, repliesByItem, row.title),
      ),
    },
  };
}

function assertUnlocked(
  row: ReviewDbRow,
  isOwner: boolean,
  getCookie: CookieLookup,
): void {
  if (!isUnlockedForRow(row, isOwner, getCookie)) {
    throw new ReviewError("REVIEW_PASSCODE_REQUIRED");
  }
}

export type CreateReviewInput = {
  title?: unknown;
  passcode?: unknown;
  ownerOnly?: unknown;
  summary?: unknown;
  verdict?: unknown;
  initialItem?: {
    anchorType: unknown;
    anchorPayload: unknown;
    category?: unknown;
    body?: unknown;
  };
};

/**
 * 创建新审阅记录（支持与首条批注原子同事务创建，避免产生空壳记录）。
 * 若设置了 4 位密码，一并返回 accessEpoch 供调用方立即签发解锁 Cookie。
 */
export async function createReview(
  ctx: AuthorizedReviewContext,
  input: CreateReviewInput,
): Promise<{
  review: ReviewDetailView;
  accessEpoch: number;
  hasPassword: boolean;
}> {
  const ownerOnly = Boolean(input.ownerOnly);
  if (ownerOnly && !ctx.isOwner) {
    throw new ReviewError("OWNER_ONLY_FORBIDDEN");
  }

  let passwordHash: string | null = null;
  if (
    input.passcode !== undefined &&
    input.passcode !== null &&
    input.passcode !== ""
  ) {
    const normalized = normalizeReviewPasscode(input.passcode);
    if (!normalized) {
      throw new ReviewError("INVALID_PASSCODE_FORMAT");
    }
    passwordHash = await hashReviewPasscode(normalized);
  }

  const summary = cleanText(input.summary);
  if (summary.length > 2000) {
    throw new ReviewError("INVALID_SUMMARY");
  }

  const verdict: ReviewVerdict =
    input.verdict === undefined ||
    input.verdict === null ||
    input.verdict === ""
      ? "none"
      : VALID_VERDICTS.has(input.verdict as ReviewVerdict)
        ? (input.verdict as ReviewVerdict)
        : (() => {
            throw new ReviewError("INVALID_VERDICT");
          })();

  let parsedInitial: {
    anchor: ProposedReviewAnchor;
    category: ReviewCategory;
    body: string;
  } | null = null;

  if (input.initialItem) {
    const anchor = sanitizeReviewAnchor(
      input.initialItem.anchorType,
      input.initialItem.anchorPayload,
    );
    if (!anchor) throw new ReviewError("INVALID_ANCHOR");
    const category = validateCategory(input.initialItem.category);
    const body = validateBodyForAnchor(
      anchor.anchorType,
      input.initialItem.body,
    );
    parsedInitial = { anchor, category, body };
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // 锁报告行防止并发超过审阅记录上限并稳定生成默认编号。
    await client.query("SELECT id FROM reports WHERE id = $1 FOR UPDATE", [
      ctx.reportId,
    ]);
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

    const title = cleanText(input.title);
    if (title.length < 1 || title.length > 40) {
      throw new ReviewError("INVALID_TITLE");
    }

    let reviewRow: ReviewDbRow | null = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const id = newId();
      const code = generateShareToken(8);
      try {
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
           RETURNING *`,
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
        reviewRow = ins.rows[0]!;
        break;
      } catch (err) {
        if ((err as { code?: string }).code !== "23505" || attempt === 4) {
          throw err;
        }
      }
    }

    const items: ReviewItemView[] = [];
    if (parsedInitial && reviewRow) {
      const itemId = newId();
      const itemIns = await client.query<ItemDbRow>(
        `INSERT INTO report_review_items (
           id, review_id, pin_number, anchor_type, anchor_payload,
           category, body, resolution, version_number, snapshot_id,
           created_by_role, created_by_name
         ) VALUES (
           $1, $2, 1, $3, $4::jsonb,
           $5, $6, 'open', $7, $8,
           $9, $10
         )
         RETURNING *`,
        [
          itemId,
          reviewRow.id,
          parsedInitial.anchor.anchorType,
          JSON.stringify(parsedInitial.anchor.anchorPayload),
          parsedInitial.category,
          parsedInitial.body,
          ctx.versionNumber,
          ctx.snapshotId,
          ctx.isOwner ? "owner" : "reviewer",
          reviewRow.title,
        ],
      );
      items.push(toItemView(itemIns.rows[0]!, new Map()));
    }

    await client.query("COMMIT");

    const row = reviewRow!;
    const detail: ReviewDetailView = {
      id: row.id,
      code: row.review_code,
      title: row.title,
      summary: row.summary,
      reportVersionNumber: ctx.versionNumber,
      verdict: row.verdict,
      sourceKind: row.source_kind,
      versionNumber: row.version_number,
      snapshotId: row.snapshot_id,
      hasPassword: Boolean(row.password_hash),
      unlocked: true,
      ownerOnly: row.owner_only,
      locked: false,
      lockedAt: null,
      itemCount: items.length,
      openCount: items.length,
      resolvedCount: 0,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      items,
    };
    return {
      review: detail,
      accessEpoch: row.access_epoch,
      hasPassword: Boolean(row.password_hash),
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export type UpdateReviewInput = {
  title?: unknown;
  summary?: unknown;
  verdict?: unknown;
  /** null 表示移除密码；4 位字母数字表示开启或更换密码；undefined 表示不修改密码。 */
  passcode?: string | null;
  locked?: unknown;
  ownerOnly?: unknown;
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
  const row = await findReviewRowByCode(ctx, code);
  assertUnlocked(row, ctx.isOwner, getCookie);

  const sets: string[] = [];
  const params: unknown[] = [row.id];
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
    if (
      typeof input.verdict !== "string" ||
      !VALID_VERDICTS.has(input.verdict as ReviewVerdict)
    ) {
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
    add("owner_only", Boolean(input.ownerOnly));
  }

  let passcodeChanged = false;
  let nextHasPassword = Boolean(row.password_hash);
  let nextEpoch = row.access_epoch;

  if (input.passcode !== undefined) {
    passcodeChanged = true;
    nextEpoch = row.access_epoch + 1;
    if (input.passcode === null || input.passcode === "") {
      add("password_hash", null);
      add("access_epoch", nextEpoch);
      nextHasPassword = false;
    } else {
      const normalized = normalizeReviewPasscode(input.passcode);
      if (!normalized) {
        throw new ReviewError("INVALID_PASSCODE_FORMAT");
      }
      const hashed = await hashReviewPasscode(normalized);
      add("password_hash", hashed);
      add("access_epoch", nextEpoch);
      nextHasPassword = true;
    }
  }

  if (sets.length > 0) {
    sets.push("updated_at = NOW()");
    await db.query(
      `UPDATE report_reviews SET ${sets.join(", ")} WHERE id = $1`,
      params,
    );
  }

  // 重新构造已解锁详情（密码变更时由 Route Handler 顺带刷新调用方 Cookie）。
  const detail = await getReviewDetail(ctx, code, () => undefined);
  // 若非作者且刚刚改了密码，绕过旧 Cookie 直接以当前已认证上下文返回最新视图。
  if (detail.status === "ok") {
    return {
      review: detail.review,
      passcodeChanged,
      hasPassword: nextHasPassword,
      accessEpoch: nextEpoch,
    };
  }

  const freshRow = await findReviewRowByCode(ctx, code);
  const itemsRes = await db.query<ItemDbRow>(
    `SELECT * FROM report_review_items WHERE review_id = $1 ORDER BY pin_number ASC`,
    [freshRow.id],
  );
  const repliesByItem = await loadRepliesForItems(
    itemsRes.rows.map((item) => item.id),
  );
  return {
    review: {
      id: freshRow.id,
      code: freshRow.review_code,
      title: freshRow.title,
      summary: freshRow.summary,
      reportVersionNumber: ctx.versionNumber,
      verdict: freshRow.verdict,
      sourceKind: freshRow.source_kind,
      versionNumber: freshRow.version_number,
      snapshotId: freshRow.snapshot_id,
      hasPassword: Boolean(freshRow.password_hash),
      unlocked: true,
      ownerOnly: freshRow.owner_only,
      locked: Boolean(freshRow.locked_at),
      lockedAt: freshRow.locked_at ? freshRow.locked_at.toISOString() : null,
      itemCount: Number(freshRow.item_count ?? 0),
      openCount: Number(freshRow.open_count ?? 0),
      resolvedCount: Number(freshRow.resolved_count ?? 0),
      createdAt: freshRow.created_at.toISOString(),
      updatedAt: freshRow.updated_at.toISOString(),
      items: itemsRes.rows.map((item) =>
        toItemView(item, repliesByItem, row.title),
      ),
    },
    passcodeChanged,
    hasPassword: nextHasPassword,
    accessEpoch: nextEpoch,
  };
}

/** 删除整条审阅记录（级联删除其全部批注与回复）。 */
export async function deleteReview(
  ctx: AuthorizedReviewContext,
  code: string,
  getCookie: CookieLookup,
): Promise<void> {
  const row = await findReviewRowByCode(ctx, code);
  assertUnlocked(row, ctx.isOwner, getCookie);
  await db.query("DELETE FROM report_reviews WHERE id = $1", [row.id]);
}

/** 向审阅记录追加一条批注（事务内分配单调递增 pin_number）。 */
export async function createReviewItem(
  ctx: AuthorizedReviewContext,
  code: string,
  input: {
    anchorType: unknown;
    anchorPayload: unknown;
    category?: unknown;
    body?: unknown;
  },
  getCookie: CookieLookup,
): Promise<ReviewItemView> {
  const anchor = sanitizeReviewAnchor(input.anchorType, input.anchorPayload);
  if (!anchor) throw new ReviewError("INVALID_ANCHOR");
  const category = validateCategory(input.category);
  const body = validateBodyForAnchor(anchor.anchorType, input.body);

  const reviewMeta = await findReviewRowByCode(ctx, code);
  assertUnlocked(reviewMeta, ctx.isOwner, getCookie);
  if (reviewMeta.locked_at) {
    throw new ReviewError("REVIEW_LOCKED");
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const lockedRes = await client.query<ReviewDbRow>(
      `SELECT * FROM report_reviews WHERE id = $1 FOR UPDATE`,
      [reviewMeta.id],
    );
    const review = lockedRes.rows[0];
    if (!review) throw new ReviewError("REVIEW_NOT_FOUND");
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
    const itemId = newId();
    const ins = await client.query<ItemDbRow>(
      `INSERT INTO report_review_items (
         id, review_id, pin_number, anchor_type, anchor_payload,
         category, body, resolution, version_number, snapshot_id,
         created_by_role, created_by_name
       ) VALUES (
         $1, $2, $3, $4, $5::jsonb,
         $6, $7, 'open', $8, $9,
         $10, $11
       )
       RETURNING *`,
      [
        itemId,
        review.id,
        pinNumber,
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

    await client.query(
      `UPDATE report_reviews
          SET next_pin_number = $2, updated_at = NOW()
        WHERE id = $1`,
      [review.id, pinNumber + 1],
    );

    await client.query("COMMIT");
    return toItemView(ins.rows[0]!, new Map());
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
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
    expectedUpdate?: unknown;
  },
  getCookie: CookieLookup,
): Promise<ReviewItemView> {
  const review = await findReviewRowByCode(ctx, code);
  assertUnlocked(review, ctx.isOwner, getCookie);

  const existingRes = await db.query<ItemDbRow>(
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

  if (
    input.expectedUpdate !== undefined &&
    input.expectedUpdate !== existing.updated_at.toISOString()
  ) {
    throw new ReviewError("ITEM_CHANGED");
  }
  const sets: string[] = [];
  const actions: ReviewChange["actions"] = [];
  const params: unknown[] = [existing.id];
  const add = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };

  if (input.body !== undefined) {
    const body = validateBodyForAnchor(existing.anchor_type, input.body);
    if (body !== existing.body) {
      add("body", body);
      actions.push("edit");
    }
  }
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
        thumbnailVersion:
          existing.anchor_payload.thumbnailVersion ?? existing.version_number,
      }
    : {};
  if (input.undoReanchor === true) {
    // 只允许恢复服务端保存的上一处定位，客户端不能指定历史版本号。
    const previous = existing.anchor_payload.previousAnchor;
    if (!previous || !input.expectedUpdate || previous.expires < Date.now())
      throw new ReviewError("ITEM_CHANGED");
    actions.push("undo");
    add("anchor_type", previous.type);
    add(
      "anchor_payload",
      JSON.stringify({ ...previous.payload, ...attachment }),
    );
    add("snapshot_id", previous.snapshot);
    add("version_number", previous.version);
  } else if (input.anchorPayload !== undefined) {
    const nextType =
      input.anchorType !== undefined ? input.anchorType : existing.anchor_type;
    const cleanAnchor = sanitizeReviewAnchor(nextType, input.anchorPayload);
    if (!cleanAnchor) throw new ReviewError("INVALID_ANCHOR");
    if (cleanAnchor.anchorType !== existing.anchor_type) {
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
    params.push(
      JSON.stringify({ role: ctx.isOwner ? "owner" : "reviewer", actions }),
    );
    sets.push(
      `changes = changes || jsonb_build_array($${params.length}::jsonb || jsonb_build_object('at', NOW()))`,
    );
    sets.push("updated_at = NOW()");
    params.push(existing.updated_at);
    const updated = await db.query<ItemDbRow>(
      `UPDATE report_review_items SET ${sets.join(", ")} WHERE id = $1
        AND date_trunc('milliseconds', updated_at) = $${params.length} RETURNING *`,
      params,
    );
    if (!updated.rows.length) throw new ReviewError("ITEM_CHANGED");
    await db.query(
      "UPDATE report_reviews SET updated_at = NOW() WHERE id = $1",
      [review.id],
    );
    const replies = await loadRepliesForItems([existing.id]);
    return toItemView(updated.rows[0]!, replies);
  }

  const replies = await loadRepliesForItems([existing.id]);
  return toItemView(existing, replies);
}

/** 删除单条批注。 */
export async function deleteReviewItem(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  getCookie: CookieLookup,
): Promise<void> {
  const review = await findReviewRowByCode(ctx, code);
  assertUnlocked(review, ctx.isOwner, getCookie);
  if (review.locked_at && !ctx.isOwner) {
    throw new ReviewError("REVIEW_LOCKED");
  }
  const del = await db.query(
    "DELETE FROM report_review_items WHERE id = $1 AND review_id = $2",
    [itemId, review.id],
  );
  if (del.rowCount === 0) {
    throw new ReviewError("ITEM_NOT_FOUND");
  }
  await db.query("UPDATE report_reviews SET updated_at = NOW() WHERE id = $1", [
    review.id,
  ]);
}

/** 在批注下新增一条回复（作者与审阅者均可多轮对话）。 */
export async function createReviewReply(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  input: { body: unknown; authorName?: unknown },
  getCookie: CookieLookup,
): Promise<ReviewReplyView> {
  const body = cleanText(input.body);
  if (body.length === 0) throw new ReviewError("BODY_REQUIRED");
  if (body.length > 2000) throw new ReviewError("INVALID_BODY");

  const review = await findReviewRowByCode(ctx, code);
  assertUnlocked(review, ctx.isOwner, getCookie);
  if (review.locked_at && !ctx.isOwner) {
    throw new ReviewError("REVIEW_LOCKED");
  }

  const itemCheck = await db.query<{ id: string }>(
    "SELECT id FROM report_review_items WHERE id = $1 AND review_id = $2 LIMIT 1",
    [itemId, review.id],
  );
  if (!itemCheck.rows[0]) {
    throw new ReviewError("ITEM_NOT_FOUND");
  }

  const cnt = await db.query<{ total: string }>(
    "SELECT COUNT(*)::text AS total FROM report_review_replies WHERE item_id = $1",
    [itemId],
  );
  if (Number(cnt.rows[0]?.total ?? 0) >= MAX_REPLIES_PER_ITEM) {
    throw new ReviewError("REPLY_LIMIT_REACHED", {
      max: MAX_REPLIES_PER_ITEM,
    });
  }

  const rawAuthor = cleanText(input.authorName);
  const authorName = ctx.isOwner
    ? ctx.ownerDisplayName
    : (rawAuthor || review.title).slice(0, 40);

  const ins = await db.query<ReplyDbRow>(
    `INSERT INTO report_review_replies (id, item_id, author_role, author_name, body)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [newId(), itemId, ctx.isOwner ? "owner" : "reviewer", authorName, body],
  );
  await db.query("UPDATE report_reviews SET updated_at = NOW() WHERE id = $1", [
    review.id,
  ]);
  return toReplyView(ins.rows[0]!);
}

/** 删除一条回复。 */
export async function deleteReviewReply(
  ctx: AuthorizedReviewContext,
  code: string,
  itemId: string,
  replyId: string,
  getCookie: CookieLookup,
): Promise<void> {
  const review = await findReviewRowByCode(ctx, code);
  assertUnlocked(review, ctx.isOwner, getCookie);
  if (review.locked_at && !ctx.isOwner) {
    throw new ReviewError("REVIEW_LOCKED");
  }
  const del = await db.query(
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
  await db.query("UPDATE report_reviews SET updated_at = NOW() WHERE id = $1", [
    review.id,
  ]);
}
