import type { PendingReview, ReviewItemView } from "../review-types";

export type QueueState =
  { phase: "idle" | "loading"; rows: null } | { phase: "ready" | "failed"; rows: PendingReview[] };
type QueueAction =
  | { type: "load" | "cancel" }
  | { type: "finish"; rows: PendingReview[] | null }
  | { type: "reset" }
  | { type: "remove-review"; code: string }
  | { type: "refresh-review"; review: PendingReview }
  | { type: "remove-item"; code: string; itemId: string }
  | { type: "replace-item"; item: ReviewItemView };
export const initialQueue: QueueState = { phase: "idle", rows: null };

export function reviewQueueState(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case "load":
      return { phase: "loading", rows: null };
    case "cancel":
      return state.phase === "loading" ? initialQueue : state;
    case "finish":
      return state.phase !== "loading"
        ? state
        : action.rows
          ? { phase: "ready", rows: action.rows }
          : { phase: "failed", rows: [] };
    case "reset":
      return initialQueue;
  }
  if (state.phase !== "ready") return state;
  if (action.type === "remove-review")
    return { ...state, rows: state.rows.filter((row) => row.code !== action.code) };
  return {
    ...state,
    rows: state.rows.map((row) => {
      switch (action.type) {
        case "refresh-review":
          return row.id === action.review.id ? action.review : row;
        case "remove-item":
          return row.code === action.code
            ? { ...row, items: row.items.filter((item) => item.id !== action.itemId) }
            : row;
        case "replace-item":
          if (row.id !== action.item.reviewId) return row;
          // 已解决的项留到撤销结束，显示层只选择未处理项。迟到的响应不能覆盖新版本。
          return {
            ...row,
            items: row.items.map((item) =>
              item.id === action.item.id && item.updatedAt <= action.item.updatedAt
                ? action.item
                : item,
            ),
          };
      }
    }),
  };
}
