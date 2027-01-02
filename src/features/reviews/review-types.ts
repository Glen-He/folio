import type {
  ProposedReviewAnchor,
} from "@/features/report-protocol/report-review-protocol";

export type ReviewVerdict =
  "none" | "approved" | "changes_requested" | "commented";

export type ReviewCategory = "question" | "suggestion" | "decision" | "note";

export type ReviewResolution = "open" | "resolved" | "wontfix";

export type ReviewSourceKind = "owner" | "share" | "board";

export type ReviewAuthorRole = "owner" | "reviewer";

export type ReviewReplyView = {
  id: string;
  itemId: string;
  authorRole: ReviewAuthorRole;
  authorName: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};

export type ReviewChange = {
  at: string;
  role: ReviewAuthorRole;
  actions: (
    ReviewResolution | "edit" | "category" | "move" | "reanchor" | "undo"
  )[];
};

export type ReviewItemView = ProposedReviewAnchor & {
  changes?: ReviewChange[];
  id: string;
  reviewId: string;
  pinNumber: number;
  preview?: { url: string; version: number };
  category: ReviewCategory;
  body: string;
  resolution: ReviewResolution;
  resolvedAt: string | null;
  versionNumber: number;
  snapshotId: string;
  createdByRole: ReviewAuthorRole;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  replies: ReviewReplyView[];
};

/** 审阅列表项（未解锁加密记录时仅返回元信息，不泄露正文与批注）。 */
export type ReviewSummaryView = {
  id: string;
  code: string;
  title: string;
  verdict: ReviewVerdict;
  sourceKind: ReviewSourceKind;
  versionNumber: number;
  snapshotId: string;
  hasPassword: boolean;
  unlocked: boolean;
  ownerOnly: boolean;
  locked: boolean;
  lockedAt: string | null;
  itemCount: number;
  openCount: number;
  resolvedCount: number;
  createdAt: string;
  updatedAt: string;
};

/** 审阅详情（已解锁或作者本人可见完整内容）。 */
export type ReviewDetailView = ReviewSummaryView & {
  summary: string;
  /** 报告当前最新版本号（用于多版本改版时轻量提示历史版本遗留批注） */
  reportVersionNumber: number;
  items: ReviewItemView[];
};

/** 仅汇总当前可见的待处理项，不声明全量计数和审阅详情。 */
export type PendingReview = Pick<ReviewDetailView,
  "id" | "code" | "title" | "createdAt" | "locked" | "reportVersionNumber" | "items"
>;

export const REVIEW_VERDICT_META: Record<
  ReviewVerdict,
  { label: string; tone: "neutral" | "success" | "warning" | "accent" }
> = {
  none: { label: "审阅中", tone: "neutral" },
  approved: { label: "同意定稿", tone: "success" },
  changes_requested: { label: "需修订复核", tone: "warning" },
  commented: { label: "补充意见", tone: "accent" },
};

export const REVIEW_RESOLUTION_META: Record<
  ReviewResolution,
  { label: string }
> = {
  open: { label: "待处理" },
  resolved: { label: "已解决" },
  wontfix: { label: "暂不调整" },
};
