import { REVIEW_ACCESS_HEADER } from "./review-protocol";
import type {
  ProposedReviewAnchor,
  ReviewAnchorPayload,
  ReviewAnchorType,
} from "@/features/reports/viewer/report-review-protocol";
import { REVIEW_CLIENT_FALLBACK_COPY } from "./review-errors";
import type {
  ReviewCategory,
  ReviewDetailView,
  ReviewItemView,
  ReviewReplyView,
  ReviewResolution,
  ReviewSummaryView,
  ReviewVerdict,
} from "./review-types";

type ClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

async function requestJson<T>(
  accessToken: string,
  url: string,
  init: RequestInit,
  fallbackError: string,
  accepted: (data: T) => boolean,
): Promise<ClientResult<T>> {
  try {
    const timeout = AbortSignal.timeout(30_000);
    const res = await fetch(url, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        [REVIEW_ACCESS_HEADER]: accessToken,
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
    const data = (await res.json().catch(() => null)) as
      (T & { error?: string; code?: string }) | null;
    if (!res.ok || !data || !accepted(data)) {
      return {
        ok: false,
        error: typeof data?.error === "string" ? data.error : fallbackError,
        code: typeof data?.code === "string" ? data.code : undefined,
      };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: REVIEW_CLIENT_FALLBACK_COPY.networkError };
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

export async function fetchReviewDetail(
  accessToken: string,
  code: string,
  signal: AbortSignal,
): Promise<
  ClientResult<
    | { status: "ok"; review: ReviewDetailView }
    | { status: "locked"; review: ReviewSummaryView }
  >
> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}`,
    { method: "GET", signal },
    REVIEW_CLIENT_FALLBACK_COPY.loadFailed,
    (data) => data.status === "ok" ? hasDetail(data) : data.status === "locked" && !!data.review?.code,
  );
}

export async function postCreateReview(
  accessToken: string,
  payload: {
    title?: string;
    passcode?: string;
    ownerOnly?: boolean;
    summary?: string;
    verdict?: ReviewVerdict;
    initialItem?: {
      anchor: ProposedReviewAnchor;
      category: ReviewCategory;
      body: string;
    };
  },
): Promise<ClientResult<{ review: ReviewDetailView }>> {
  return requestJson(
    accessToken,
    "/api/reviews",
    {
      method: "POST",
      body: JSON.stringify({
        title: payload.title,
        passcode: payload.passcode,
        ownerOnly: payload.ownerOnly,
        summary: payload.summary,
        verdict: payload.verdict,
        initialItem: payload.initialItem
          ? {
              anchorType: payload.initialItem.anchor.anchorType,
              anchorPayload: payload.initialItem.anchor.anchorPayload,
              category: payload.initialItem.category,
              body: payload.initialItem.body,
            }
          : undefined,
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
  code: string,
  payload: {
    anchor: ProposedReviewAnchor;
    category: ReviewCategory;
    body: string;
  },
): Promise<ClientResult<{ item: ReviewItemView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items`,
    {
      method: "POST",
      body: JSON.stringify({
        anchorType: payload.anchor.anchorType,
        anchorPayload: payload.anchor.anchorPayload,
        category: payload.category,
        body: payload.body,
      }),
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
    expectedUpdate?: string;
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
  code: string,
  itemId: string,
  payload: { body: string },
): Promise<ClientResult<{ reply: ReviewReplyView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}/replies`,
    {
      method: "POST",
      body: JSON.stringify(payload),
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
