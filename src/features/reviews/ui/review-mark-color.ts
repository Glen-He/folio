import type { ReviewMarkColor } from "@/features/report-protocol/report-review-protocol";
import type { ReviewCategory, ReviewItemView } from "../review-types";

const categoryColors: Record<ReviewCategory, ReviewMarkColor> = {
  suggestion: "accent",
  question: "warning",
  decision: "danger",
  note: "purple",
};

/** 解决状态只改变展示，重新打开后恢复原标注色。 */
export function reviewMarkColor(item: ReviewItemView) {
  if (item.resolution !== "open") return item.resolution;
  return "color" in item.anchorPayload
    ? item.anchorPayload.color
    : categoryColors[item.category];
}
