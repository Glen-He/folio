import {
  sanitizeReviewAnchor,
  type ProposedReviewAnchor,
} from "@/features/report-protocol/report-review-protocol";
import type { ReviewItemView } from "../review-types";

export type EditDraft = { itemId: string; body: string; expectedUpdate: string };
export function startEditDraft(item: Pick<ReviewItemView, "id" | "body" | "updatedAt">): EditDraft {
  return { itemId: item.id, body: item.body, expectedUpdate: item.updatedAt };
}

/** 恢复时只核对目标仍存在，不能把新版本当作编辑起点。 */
export function restoreEditDraft(items: Pick<ReviewItemView, "id">[], value: unknown): EditDraft | null {
  if (
    !value ||
    typeof value !== "object" ||
    !("itemId" in value) ||
    typeof value.itemId !== "string" ||
    !("body" in value) ||
    typeof value.body !== "string" ||
    !("expectedUpdate" in value) ||
    typeof value.expectedUpdate !== "string" ||
    !items.some((item) => item.id === value.itemId)
  )
    return null;
  return { itemId: value.itemId, body: value.body, expectedUpdate: value.expectedUpdate };
}

const REVIEW_SEEN_STORAGE_KEY = "workspace:v1:review-seen";

export function readSeenMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(REVIEW_SEEN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeReviewSeen(code: string, updatedAt?: string): Record<string, number> {
  const map = readSeenMap();
  const ts = Math.max(
    Date.now(),
    updatedAt && Number.isFinite(Date.parse(updatedAt)) ? Date.parse(updatedAt) : 0,
  );
  map[code] = ts;
  const entries = Object.entries(map);
  if (entries.length > 200) {
    entries.sort((a, b) => b[1] - a[1]);
    const trimmed = Object.fromEntries(entries.slice(0, 200));
    try {
      window.localStorage.setItem(REVIEW_SEEN_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // 忽略配额异常
    }
    return trimmed;
  }
  try {
    window.localStorage.setItem(REVIEW_SEEN_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略配额异常
  }
  return map;
}

export function draftKeyForDetail(revisionId: string, code: string): string {
  return `workspace:v1:review-draft:${revisionId}:${code}`;
}

export function draftKeyForNew(revisionId: string, title: string): string {
  return `workspace:v1:review-draft:new:${revisionId}:${title}`;
}

export function readStoredDraft(key: string): {
  draftAnchor: ProposedReviewAnchor | null;
  draftBody: string;
} | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      anchorType?: unknown;
      anchorPayload?: unknown;
      body?: unknown;
    };
    const anchor =
      parsed.anchorType !== undefined
        ? sanitizeReviewAnchor(parsed.anchorType, parsed.anchorPayload)
        : null;
    const body = typeof parsed.body === "string" ? parsed.body.slice(0, 2000) : "";
    if (!anchor && body.trim().length === 0) return null;
    return { draftAnchor: anchor, draftBody: body };
  } catch {
    return null;
  }
}

export function writeStoredDraft(key: string, anchor: ProposedReviewAnchor | null, body: string) {
  try {
    if (!anchor && body.trim().length === 0) {
      window.sessionStorage.removeItem(key);
      return;
    }
    window.sessionStorage.setItem(
      key,
      JSON.stringify({
        anchorType: anchor?.anchorType,
        anchorPayload: anchor?.anchorPayload,
        body,
      }),
    );
  } catch {
    // 忽略隐私模式或配额异常
  }
}

export function removeStoredDraft(key: string | null) {
  if (!key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // 忽略存储异常
  }
}
