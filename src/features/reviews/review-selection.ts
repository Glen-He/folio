import type {
  AnnotationShapePayload,
  SectionAnchorPayload,
  TextQuotePayload,
} from "@/features/report-protocol/report-review-protocol";
import { describeItemAnchor } from "./review-export";
import type { ReviewItemView, ReviewResolution } from "./review-types";

export type ReviewStatusFilter = ReviewResolution | "all";
export type ReviewQuery = {
  text: string;
  section: string;
  order: "document" | "created";
  previous: boolean;
  // 按开启时的未读集合浏览，读完一条不会导致当前卡片立即消失。
  unread?: ReadonlySet<string>;
};

export function initialQuery(isOwner: boolean): ReviewQuery {
  return {
    text: "",
    section: "",
    order: isOwner ? "document" : "created",
    previous: false,
  };
}

// 整篇意见置顶。页面没有稳定坐标时保留编号顺序，不因折叠行展开或滚动重排。
function position(item: ReviewItemView) {
  if (item.anchorType === "document") return [-1];
  if (item.anchorType !== "annotation_shape") {
    const section = item.anchorPayload as
      SectionAnchorPayload | TextQuotePayload;
    if (item.anchorType === "section") return [section.sectionIndex, -1];
    const quote = section as TextQuotePayload;
    return [section.sectionIndex, quote.pageNumber ?? 0, quote.sectionY ?? 0];
  }
  const { container, shapes } = item.anchorPayload as AnnotationShapePayload;
  const s = shapes[0];
  const y = !s
    ? 0
    : s.kind === "freehand"
      ? s.points[0]?.[1]
      : s.kind === "arrow"
        ? s.y2
        : s.y;
  return [
    container.sectionIndex,
    container.pageNumber ?? 0,
    container.sectionY ?? y ?? 0,
  ];
}

function compareDocumentOrder(a: ReviewItemView, b: ReviewItemView) {
  const x = position(a),
    y = position(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff) return diff;
  }
  return a.pinNumber - b.pinNumber;
}

export function selectReviewItems(
  items: ReviewItemView[],
  query: ReviewQuery,
  status: ReviewStatusFilter,
  version: number,
) {
  const search = query.text.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (query.unread && !query.unread.has(item.id)) return false;
    if (status !== "all" && item.resolution !== status) return false;
    if (
      query.previous &&
      (item.versionNumber >= version || item.resolution !== "open")
    )
      return false;
    const meta = describeItemAnchor(item);
    if (query.section && meta.section !== query.section) return false;
    return (
      !search ||
      [
        `#${item.pinNumber}`,
        item.body,
        item.createdByName,
        meta.section,
        meta.quote,
        meta.nearbyText,
        meta.location,
        ...item.replies.flatMap((reply) => [reply.body, reply.authorName]),
      ].some((value) => value?.toLowerCase().includes(search))
    );
  });
  return filtered.sort(
    query.order === "document"
      ? compareDocumentOrder
      : (a, b) => a.pinNumber - b.pinNumber,
  );
}
