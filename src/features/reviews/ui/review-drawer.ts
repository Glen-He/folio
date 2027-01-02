import type { ReviewSummaryView, ReviewItemView, ReviewDetailView } from "../review-types";
import type { PendingReviewDraftConfig } from "./review-list-panel";
export type DrawerMode =
  | { kind: "list" }
  | { kind: "locked"; review: ReviewSummaryView }
  | { kind: "detail"; review: ReviewDetailView }
  | { kind: "new"; config: PendingReviewDraftConfig };

export function withItems(review: ReviewDetailView, items: ReviewItemView[]): DrawerMode {
  const openCount = items.filter((item) => item.resolution === "open").length;
  return {
    kind: "detail",
    review: {
      ...review,
      items,
      itemCount: items.length,
      openCount,
      resolvedCount: items.filter((item) => item.resolution === "resolved").length,
    },
  };
}
