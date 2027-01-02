import { REVIEW_ACCESS_HEADER } from "./review-protocol";
import {
  sanitizeReviewAnchor,
  type ProposedReviewAnchor,
  type ReviewAnchorPayload,
  type ReviewAnchorType,
} from "@/features/report-protocol/report-review-protocol";
import { REVIEW_CLIENT_FALLBACK_COPY } from "./review-errors";
import type {
  PendingReview,
  ReviewCategory,
  ReviewDetailView,
  ReviewItemView,
  ReviewReplyView,
  ReviewResolution,
  ReviewSummaryView,
  ReviewVerdict,
} from "./review-types";

type ClientResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

// 只保留不透明操作编号。未确认的请求可在同一标签页安全重试，不落盘凭据或输入。
const pending = new Map<string, { id: string; until: number }>();
const operationPrefix = "workspace:v1:operation:";
async function pendingOperation(revision: string, url: string, body: string) {
  const fingerprint = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([revision, location.pathname, url, body])),
  );
  const key =
    operationPrefix +
    Array.from(new Uint8Array(fingerprint), (b) => b.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  for (const [name, op] of pending) if (op.until <= now) pending.delete(name);
  let op = pending.get(key);
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!op && typeof stored?.id === "string" && Number.isFinite(stored.until) && stored.until > now)
      op = { id: stored.id, until: stored.until };
  } catch {}
  op ??= { id: crypto.randomUUID(), until: now + 86400000 };
  pending.set(key, op);
  try {
    sessionStorage.setItem(key, JSON.stringify(op));
  } catch {}
  return {
    id: op.id,
    confirm() {
      if (pending.get(key) !== op) return;
      pending.delete(key);
      try {
        sessionStorage.removeItem(key);
      } catch {}
    },
  };
}

async function requestJson<T>(
  accessToken: string,
  url: string,
  { revisionId, ...init }: RequestInit & { revisionId?: string },
  fallbackError: string,
  accepted: (data: T) => boolean,
): Promise<ClientResult<T>> {
  const creating = revisionId !== undefined;
  const unknown = { ok: false as const, error: REVIEW_CLIENT_FALLBACK_COPY.unknownResult };
  let operation: Awaited<ReturnType<typeof pendingOperation>> | undefined;
  try {
    if (creating) operation = await pendingOperation(revisionId, url, String(init.body));
    const timeout = AbortSignal.timeout(30_000);
    const res = await fetch(url, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        [REVIEW_ACCESS_HEADER]: accessToken,
        ...(operation && { "Idempotency-Key": operation.id }),
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null;
    if (creating && (res.status >= 500 || !data || (res.ok && !accepted(data)))) return unknown;
    if (!res.ok || !data || !accepted(data)) {
      // 本次拒绝不能证明上次断线前没有提交。凭据恢复后仍需沿用原编号。
      return {
        ok: false,
        error: typeof data?.error === "string" ? data.error : fallbackError,
        code: typeof data?.code === "string" ? data.code : undefined,
      };
    }
    operation?.confirm();
    return { ok: true, data };
  } catch {
    return creating ? unknown : { ok: false, error: REVIEW_CLIENT_FALLBACK_COPY.networkError };
  }
}

function hasDetail(data: { review: ReviewDetailView }) {
  return !!data.review?.code && Array.isArray(data.review.items);
}

function hasItem(data: { item: ReviewItemView }) {
  return !!data.item?.id && typeof data.item.updatedAt === "string" && Array.isArray(data.item.replies);
}

export async function fetchReviewList(
  accessToken: string,
  signal: AbortSignal,
): Promise<ClientResult<{ reviews: ReviewSummaryView[] }>> {
  return requestJson(
    accessToken,
    "/api/reviews",
    { method: "GET", signal },
    REVIEW_CLIENT_FALLBACK_COPY.loadFailed,
    (data) => Array.isArray(data.reviews),
  );
}

export function fetchPendingReviews(accessToken: string, signal: AbortSignal) {
  return requestJson<{ reviews: PendingReview[] }>(
    accessToken,
    "/api/reviews/pending",
    { method: "GET", signal },
    REVIEW_CLIENT_FALLBACK_COPY.loadFailed,
    (data) =>
      Array.isArray(data.reviews) &&
      data.reviews.every((review) => !!review?.code && Array.isArray(review.items)),
  );
}

export async function fetchReviewDetail(
  accessToken: string,
  code: string,
  signal: AbortSignal,
): Promise<
  ClientResult<
    { status: "ok"; review: ReviewDetailView } | { status: "locked"; review: ReviewSummaryView }
  >
> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}`,
    { method: "GET", signal },
    REVIEW_CLIENT_FALLBACK_COPY.loadFailed,
    (data) =>
      data.status === "ok" ? hasDetail(data) : data.status === "locked" && !!data.review?.code,
  );
}

type NewItem = {
  anchor: ProposedReviewAnchor;
  category: ReviewCategory;
  body: string;
};

// 草稿从存储恢复时会规范化锚点。首次发送也使用同一表示，避免重试时指纹变化。
function itemBody({ anchor, category, body }: NewItem) {
  const clean = sanitizeReviewAnchor(anchor.anchorType, anchor.anchorPayload);
  if (!clean) return null;
  return { ...clean, category, body: body.trim() };
}

export async function postCreateReview(
  accessToken: string,
  revisionId: string,
  payload: {
    title: string;
    passcode?: string;
    ownerOnly?: boolean;
    summary?: string;
    verdict?: ReviewVerdict;
    initialItem?: NewItem;
  },
): Promise<ClientResult<{ review: ReviewDetailView }>> {
  const initialItem = payload.initialItem && itemBody(payload.initialItem);
  if (initialItem === null) return { ok: false, error: REVIEW_CLIENT_FALLBACK_COPY.saveFailed };
  return requestJson(
    accessToken,
    "/api/reviews",
    {
      method: "POST",
      revisionId,
      body: JSON.stringify({
        title: payload.title.trim(),
        passcode: payload.passcode?.trim().toUpperCase(),
        ownerOnly: payload.ownerOnly ?? false,
        summary: payload.summary?.trim() ?? "",
        verdict: payload.verdict ?? "none",
        initialItem,
      }),
    },
    REVIEW_CLIENT_FALLBACK_COPY.saveFailed,
    hasDetail,
  );
}

export async function patchReviewMeta(
  accessToken: string,
  code: string,
  payload: {
    title?: string;
    summary?: string;
    verdict?: ReviewVerdict;
    passcode?: string | null;
    locked?: boolean;
    ownerOnly?: boolean;
  },
): Promise<ClientResult<{ review: ReviewDetailView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    REVIEW_CLIENT_FALLBACK_COPY.saveFailed,
    hasDetail,
  );
}

export async function requestDeleteReview(
  accessToken: string,
  code: string,
): Promise<ClientResult<{ ok: true }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}`,
    { method: "DELETE" },
    REVIEW_CLIENT_FALLBACK_COPY.deleteFailed,
    (data) => data.ok === true,
  );
}

export async function postUnlockReview(
  accessToken: string,
  code: string,
  passcode: string,
  signal: AbortSignal,
): Promise<ClientResult<{ review: ReviewDetailView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/unlock`,
    {
      method: "POST",
      signal,
      body: JSON.stringify({ passcode }),
    },
    REVIEW_CLIENT_FALLBACK_COPY.unlockFailed,
    hasDetail,
  );
}

export async function postCreateReviewItem(
  accessToken: string,
  revisionId: string,
  code: string,
  payload: NewItem,
): Promise<ClientResult<{ item: ReviewItemView }>> {
  const body = itemBody(payload);
  if (!body) return { ok: false, error: REVIEW_CLIENT_FALLBACK_COPY.saveFailed };
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items`,
    {
      method: "POST",
      revisionId,
      body: JSON.stringify(body),
    },
    REVIEW_CLIENT_FALLBACK_COPY.saveFailed,
    hasItem,
  );
}

export async function patchReviewItem(
  accessToken: string,
  code: string,
  itemId: string,
  payload: {
    body?: string;
    category?: ReviewCategory;
    resolution?: ReviewResolution;
    anchorType?: ReviewAnchorType;
    anchorPayload?: ReviewAnchorPayload;
    reanchor?: boolean;
    undoReanchor?: boolean;
    expectedUpdate: string;
  },
): Promise<ClientResult<{ item: ReviewItemView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    REVIEW_CLIENT_FALLBACK_COPY.saveFailed,
    hasItem,
  );
}

export async function requestDeleteReviewItem(
  accessToken: string,
  code: string,
  itemId: string,
): Promise<ClientResult<{ ok: true }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`,
    { method: "DELETE", keepalive: true },
    REVIEW_CLIENT_FALLBACK_COPY.deleteFailed,
    (data) => data.ok === true,
  );
}

export async function postCreateReviewReply(
  accessToken: string,
  revisionId: string,
  code: string,
  itemId: string,
  payload: { body: string },
): Promise<ClientResult<{ reply: ReviewReplyView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}/replies`,
    {
      method: "POST",
      revisionId,
      body: JSON.stringify({ body: payload.body.trim() }),
    },
    REVIEW_CLIENT_FALLBACK_COPY.saveFailed,
    (data) => !!data.reply?.id,
  );
}

export async function requestDeleteReviewReply(
  accessToken: string,
  code: string,
  itemId: string,
  replyId: string,
): Promise<ClientResult<{ ok: true }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}/replies/${encodeURIComponent(replyId)}`,
    { method: "DELETE" },
    REVIEW_CLIENT_FALLBACK_COPY.deleteFailed,
    (data) => data.ok === true,
  );
}
