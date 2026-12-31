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
  | { ok: false; error: string; code?: string; status?: number };

async function requestJson<T>(
  accessToken: string,
  url: string,
  init: RequestInit,
  fallbackError: string,
): Promise<ClientResult<T>> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        [REVIEW_ACCESS_HEADER]: accessToken,
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    const data = (await res.json().catch(() => null)) as
      (T & { error?: string; code?: string }) | null;
    if (!res.ok || !data) {
      return {
        ok: false,
        error: data?.error ?? fallbackError,
        code: data?.code,
        status: res.status,
      };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: REVIEW_CLIENT_FALLBACK_COPY.networkError };
  }
}

export async function fetchReviewList(
  accessToken: string,
): Promise<ClientResult<{ reviews: ReviewSummaryView[] }>> {
  return requestJson(
    accessToken,
    "/api/reviews",
    { method: "GET" },
    REVIEW_CLIENT_FALLBACK_COPY.loadFailed,
  );
}

export async function fetchReviewDetail(
  accessToken: string,
  code: string,
): Promise<
  ClientResult<
    | { status: "ok"; review: ReviewDetailView }
    | { status: "locked"; review: ReviewSummaryView }
  >
> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}`,
    { method: "GET" },
    REVIEW_CLIENT_FALLBACK_COPY.loadFailed,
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
  );
}

export async function postUnlockReview(
  accessToken: string,
  code: string,
  passcode: string,
): Promise<ClientResult<{ review: ReviewDetailView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/unlock`,
    {
      method: "POST",
      body: JSON.stringify({ passcode }),
    },
    REVIEW_CLIENT_FALLBACK_COPY.unlockFailed,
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
  );
}

export async function postCreateReviewReply(
  accessToken: string,
  code: string,
  itemId: string,
  payload: { body: string; authorName?: string },
): Promise<ClientResult<{ reply: ReviewReplyView }>> {
  return requestJson(
    accessToken,
    `/api/reviews/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}/replies`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    REVIEW_CLIENT_FALLBACK_COPY.saveFailed,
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
  );
}
