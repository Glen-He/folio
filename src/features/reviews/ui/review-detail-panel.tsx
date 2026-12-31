"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  REVIEW_DISPLAY_COLORS,
  type ProposedReviewAnchor,
  type ReviewSectionOutline,
} from "@/features/reports/viewer/report-review-protocol";
import {
  COPY_FEEDBACK_MS,
  CopyPillButton,
  writeClipboardText,
} from "@/shared/ui/copy-feedback-button";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import {
  IconClock,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconCopy,
  IconDownload,
  IconEdit,
  IconPin,
  IconEye,
  IconEyeOff,
  IconLink,
  IconLock,
  IconMessageSquare,
  IconMoreHorizontal,
  IconSliders,
  IconTrash,
} from "@/shared/ui/icons";
import { ToggleSwitch } from "@/shared/ui/toggle-switch";
import { Modal } from "@/shared/ui/modal/modal";
import { SearchField } from "@/shared/ui/search-field";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { SelectMenu } from "@/shared/ui/select-menu";
import { REVIEW_CLIENT_FALLBACK_COPY } from "@/features/reviews/review-errors";
import {
  describeItemAnchor,
  formatReviewMarkdown,
  formatReviewForAI,
  formatReviewReceipt,
  formatSingleItemMarkdown,
  itemHasCameraView,
} from "@/features/reviews/review-export";
import {
  REVIEW_VERDICT_META,
  type ReviewCategory,
  type ReviewDetailView,
  type ReviewItemView,
  type ReviewResolution,
  type ReviewVerdict,
} from "@/features/reviews/review-types";
import { formatReviewTime } from "./review-format-time";
import { readingLink } from "./reading-link";
import { reviewMarkColor } from "./review-mark-color";
import {
  initialQuery,
  selectReviewItems,
  type ReviewQuery,
  type ReviewStatusFilter,
} from "../review-selection";
import { ActionMenu } from "@/shared/ui/action-menu";
import { ReviewSettingsModal } from "./review-settings-modal";
import { ReviewVerdictModal } from "./review-verdict-modal";

const changeLabels = {
  open: "重新打开",
  resolved: "标记解决",
  wontfix: "暂不调整",
  edit: "编辑正文",
  category: "更改分类",
  move: "调整标注",
  reanchor: "重新标定",
  undo: "撤销标定",
};

function ReviewEditorActions({
  busy,
  error,
  errorId,
  reply = false,
  disabled = false,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  error?: string;
  errorId?: string;
  reply?: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const label = error?.endsWith("失败") ? "重试" : reply ? "发送" : "保存";
  return (
    <div className="review-editor-actions">
      {error !== undefined && (
        <p id={errorId} role="alert" className="type-compact">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="btn-pill-sm btn-pill-short"
      >
        取消
      </button>
      <button
        type="button"
        disabled={busy || disabled}
        aria-busy={busy}
        onClick={onSubmit}
        className="btn-pill-primary btn-pill-short"
      >
        {busy ? label + "中" : label}
      </button>
    </div>
  );
}

type CopyActionKey = "ai" | "open-md" | "all-md" | "receipt";

export function ReviewDetailPanel({
  reportTitle,
  review,
  pendingTitle,
  pendingHasPasscode,
  isOwner,
  showMarks,
  statusFilter,
  query,
  unread,
  onCompare,
  onQuery,
  visibleItems,
  chapterMenu,
  onStep,
  currentIndex,
  selectedItemId,
  hoveredItemId,
  editingItemId,
  editBody,
  bare,
  reply,
  onReplyChange,
  reanchoringItemId,
  orphanedIds,
  sections,
  draftAnchor,
  draftBody,
  useInlineCanvasComposer,
  submittingItem,
  fromQueue,
  onBack,
  onClose,
  onToggleShowMarks,
  continuous,
  onContinuous,
  onStatusFilterChange,
  onSelectItem,
  onRestoreCameraView,
  onHoverItem,
  onStartEditItem,
  onEditBodyChange,
  onCancelEditItem,
  onStartReanchor,
  onCancelReanchor,
  onChangeDraftAnchor,
  onDraftBodyChange,
  onCancelDraft,
  onSubmitDraft,
  onUpdateItem,
  onDeleteItem,
  onScheduleDeleteItem,
  onCreateReply,
  onDeleteReply,
  onUpdateReviewMeta,
  onDeleteReview,
}: {
  reportTitle: string;
  review: ReviewDetailView | null;
  pendingTitle?: string;
  pendingHasPasscode?: boolean;
  isOwner: boolean;
  showMarks: boolean;
  continuous: boolean;
  onContinuous: (value: boolean) => void;
  statusFilter: ReviewStatusFilter;
  visibleItems: ReviewItemView[];
  query: ReviewQuery;
  unread: ReadonlySet<string>;
  onCompare: (item: ReviewItemView) => void;
  onQuery: (query: ReviewQuery) => void;
  chapterMenu: ReactNode;
  onStep: (delta: -1 | 1) => void;
  currentIndex: number;
  selectedItemId: string | null;
  hoveredItemId: string | null;
  editingItemId: string | null;
  editBody: string;
  bare: boolean;
  reply: { itemId: string; body: string } | null;
  onReplyChange: (reply: { itemId: string; body: string } | null) => void;
  reanchoringItemId: string | null;
  orphanedIds: Set<string>;
  sections: ReviewSectionOutline[];
  draftAnchor: ProposedReviewAnchor | null;
  draftBody: string;
  useInlineCanvasComposer: boolean;
  submittingItem: boolean;
  fromQueue: boolean;
  onBack: () => void;
  onClose: () => void;
  onToggleShowMarks: () => void;
  onStatusFilterChange: (next: ReviewStatusFilter) => void;
  onSelectItem: (item: ReviewItemView) => void;
  onRestoreCameraView: (item: ReviewItemView) => void;
  onHoverItem: (itemId: string | null) => void;
  onStartEditItem: (item: ReviewItemView) => void;
  onEditBodyChange: (body: string) => void;
  onCancelEditItem: () => void;
  onStartReanchor: (item: ReviewItemView) => void;
  onCancelReanchor: () => void;
  onChangeDraftAnchor: (anchor: ProposedReviewAnchor) => void;
  onDraftBodyChange: (next: string) => void;
  onCancelDraft: () => void;
  onSubmitDraft: (input: {
    anchor: ProposedReviewAnchor;
    category: ReviewCategory;
    body: string;
  }) => Promise<string | null>;
  onUpdateItem: (
    reviewCode: string,
    itemId: string,
    payload: {
      body?: string;
      category?: ReviewCategory;
      resolution?: ReviewResolution;
    },
  ) => Promise<string | null>;
  onDeleteItem: (reviewCode: string, itemId: string) => Promise<string | null>;
  onScheduleDeleteItem: (reviewCode: string, item: ReviewItemView) => void;
  onCreateReply: (
    reviewCode: string,
    itemId: string,
    body: string,
  ) => Promise<string | null>;
  onDeleteReply: (
    reviewCode: string,
    itemId: string,
    replyId: string,
  ) => Promise<string | null>;
  onUpdateReviewMeta: (payload: {
    title?: string;
    summary?: string;
    verdict?: ReviewVerdict;
    passcode?: string | null;
    locked?: boolean;
    ownerOnly?: boolean;
  }) => Promise<string | null>;
  onDeleteReview: () => Promise<string | null>;
}) {
  const [draftError, setDraftError] = useState("");
  const [editError, setEditError] = useState("");
  const [replyError, setReplyError] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const replyInputRef = useRef<HTMLTextAreaElement>(null);
  const replyingItemId = reply?.itemId;
  useEffect(() => {
    if (replyingItemId) replyInputRef.current?.focus();
  }, [replyingItemId]);
  const replyBody = reply?.body ?? "";
  const [replySaving, setReplySaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ReviewItemView | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const [actionsTrigger, setActionsTrigger] =
    useState<HTMLButtonElement | null>(null);
  const [copiedAction, setCopiedAction] = useState<CopyActionKey | null>(null);
  const [actionCopied, setActionCopied] = useState(false);
  const [itemTrigger, setItemTrigger] = useState<{
    id: string;
    node: HTMLButtonElement;
  } | null>(null);
  const [itemCopiedKey, setItemCopiedKey] = useState<string | null>(null);
  const [verdictOpen, setVerdictOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [metaSaving, setMetaSaving] = useState(false);
  const [reviewDeleting, setReviewDeleting] = useState(false);

  const draftInputRef = useRef<HTMLTextAreaElement | null>(null);
  const editInputRef = useRef<HTMLTextAreaElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const prevDraftTypeRef = useRef<string | null>(null);
  const copyCloseTimerRef = useRef<number | null>(null);
  const actionCheckTimerRef = useRef<number | null>(null);
  const itemCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyCloseTimerRef.current !== null) {
        window.clearTimeout(copyCloseTimerRef.current);
      }
      if (actionCheckTimerRef.current !== null) {
        window.clearTimeout(actionCheckTimerRef.current);
      }
      if (itemCopyTimerRef.current !== null) {
        window.clearTimeout(itemCopyTimerRef.current);
      }
    };
  }, []);

  const items = review?.items ?? [];
  const canEdit = !(review?.locked ?? false);
  const displayTitle = review?.title || pendingTitle || "新审阅记录";

  const openCount = items.filter((i) => i.resolution === "open").length;
  const resolvedCount = items.filter((i) => i.resolution === "resolved").length;
  const deferred = items.length - openCount - resolvedCount;
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const comparing = items.find((item) => item.id === compareId);
  const previewItem = items.find((item) => item.id === previewId);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const historyItem = review?.items.find((item) => item.id === historyId);
  const [filterOpen, setFilterOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const version = review?.reportVersionNumber ?? 0;
  const older = items.filter(
    (item) => item.versionNumber < version && item.resolution === "open",
  );
  const filtering =
    query.section || query.text || query.previous || query.unread;
  const canStep = visibleItems.length > 1;
  // 章节是待选择的维度，计数只排除章节自身的限制。
  const chapterCounts = new Map<string, number>();
  if (filterOpen) {
    const scope = selectReviewItems(
      items,
      { ...query, section: "" },
      statusFilter,
      version,
    );
    for (const item of scope) {
      const section = describeItemAnchor(item).section;
      chapterCounts.set(section, (chapterCounts.get(section) ?? 0) + 1);
    }
  }
  const chapterNames = [
    ...new Set(
      items.map((item) => describeItemAnchor(item).section).filter(Boolean),
    ),
  ];

  const showSidebarComposer =
    Boolean(draftAnchor) && canEdit && !useInlineCanvasComposer;

  // 仅当侧栏输入框呈现（章节/整篇或 bare 模式）时聚焦侧栏文本框；画布图形/划词由画布就近浮卡负责聚焦。
  useEffect(() => {
    if (showSidebarComposer && draftAnchor) {
      if (prevDraftTypeRef.current === null) {
        draftInputRef.current?.focus({ preventScroll: true });
      }
      prevDraftTypeRef.current = draftAnchor.anchorType;
    } else {
      prevDraftTypeRef.current = null;
    }
  }, [draftAnchor, showSidebarComposer]);

  // 切换到行内编辑时自动聚焦输入框（含画布双击触发）
  useEffect(() => {
    if (editingItemId) {
      editInputRef.current?.focus({ preventScroll: true });
    }
  }, [editingItemId]);

  // 正文点击某个图钉或高亮时，侧栏自动滚到对应批注卡。
  useEffect(() => {
    if (!selectedItemId) return;
    const node = itemRefs.current.get(selectedItemId);
    if (node) {
      node.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "nearest",
      });
    }
  }, [selectedItemId]);

  async function handleSaveDraft() {
    if (!draftAnchor || submittingItem) return;
    const body = draftBody.trim();
    if (draftAnchor.anchorType !== "annotation_shape" && body.length === 0) {
      setDraftError("请输入批注内容");
      draftInputRef.current?.focus({ preventScroll: true });
      return;
    }
    setDraftError("");
    const err = await onSubmitDraft({
      anchor: draftAnchor,
      category: "suggestion",
      body,
    });
    if (err) {
      setDraftError("保存失败");
      toast.error(err);
      return;
    }
    onDraftBodyChange("");
    if (statusFilter === "resolved") onStatusFilterChange("open");
  }

  async function copyInMenu(key: CopyActionKey, text: string) {
    try {
      await writeClipboardText(text);
      setCopiedAction(key);
      setActionCopied(true);
      if (copyCloseTimerRef.current !== null) {
        window.clearTimeout(copyCloseTimerRef.current);
      }
      if (actionCheckTimerRef.current !== null) {
        window.clearTimeout(actionCheckTimerRef.current);
      }
      copyCloseTimerRef.current = window.setTimeout(() => {
        setActionsTrigger(null);
        setCopiedAction(null);
        copyCloseTimerRef.current = null;
      }, 750);
      actionCheckTimerRef.current = window.setTimeout(() => {
        setActionCopied(false);
        actionCheckTimerRef.current = null;
      }, COPY_FEEDBACK_MS);
    } catch {
      toast.error(REVIEW_CLIENT_FALLBACK_COPY.copyFailed);
    }
  }

  async function handleExportMarkdown(onlyOpen: boolean, download: boolean) {
    const md = formatReviewMarkdown({
      reportTitle,
      reviewTitle: displayTitle,
      verdict: review?.verdict,
      summary: review?.summary,
      items,
      onlyOpen,
    });
    if (download) {
      setActionsTrigger(null);
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${reportTitle}-审阅清单.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return;
    }
    await copyInMenu(onlyOpen ? "open-md" : "all-md", md);
  }

  async function handleCopyReceipt() {
    if (!review) return;
    const reviewUrl = readingLink(location.href, { review: review.code });
    const text = formatReviewReceipt({
      reportTitle,
      reviewTitle: displayTitle,
      reviewUrl,
      items,
    });
    await copyInMenu("receipt", text);
  }

  async function copyInItemMenu(key: string, text: string) {
    try {
      await writeClipboardText(text);
      setItemCopiedKey(key);
      if (itemCopyTimerRef.current !== null) {
        window.clearTimeout(itemCopyTimerRef.current);
      }
      itemCopyTimerRef.current = window.setTimeout(() => {
        setItemTrigger(null);
        setItemCopiedKey(null);
        itemCopyTimerRef.current = null;
      }, 750);
    } catch {
      toast.error(REVIEW_CLIENT_FALLBACK_COPY.copyFailed);
    }
  }

  function codeOf(): string {
    return review?.code ?? "";
  }

  async function saveEdit(item: ReviewItemView) {
    const code = codeOf();
    if (!code || editSaving) return;
    setEditError("");
    setEditSaving(true);
    const err = await onUpdateItem(code, item.id, {
      body: editBody.trim(),
    });
    setEditSaving(false);
    if (err) {
      setEditError("保存失败");
      toast.error(err);
      return;
    }
    onCancelEditItem();
  }

  async function toggleResolution(item: ReviewItemView, defer = false) {
    const code = codeOf();
    if (!code) return;
    const next: ReviewResolution =
      item.resolution === "open" ? (defer ? "wontfix" : "resolved") : "open";
    const err = await onUpdateItem(code, item.id, { resolution: next });
    if (err) toast.error(err);
  }

  async function confirmDeleteItem() {
    if (!deleteTarget || deletingItem) return;
    const code = codeOf();
    if (!code) return;
    setDeletingItem(true);
    const err = await onDeleteItem(code, deleteTarget.id);
    setDeletingItem(false);
    if (err) {
      toast.error(err);
      return;
    }
    setDeleteTarget(null);
  }

  async function submitReply(item: ReviewItemView) {
    const code = codeOf();
    const body = replyBody.trim();
    if (!code || !body || replySaving) return;
    setReplyError("");
    setReplySaving(true);
    const err = await onCreateReply(code, item.id, body);
    setReplySaving(false);
    if (err) {
      setReplyError("发送失败");
      toast.error(err);
      return;
    }
    onReplyChange(null);
  }

  return (
    <>
      <header className="review-drawer-head">
        <div className="review-drawer-title-group">
          <button
            type="button"
            onClick={onBack}
            aria-label={fromQueue ? "返回待处理清单" : "返回审阅列表"}
            className="btn-panel-nav"
          >
            <IconChevronLeft className="size-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="review-drawer-title" title={displayTitle}>
                {displayTitle}
              </h2>
              {(review?.hasPassword || pendingHasPasscode) && (
                <IconLock className="h-3.5 w-3.5 shrink-0 text-[var(--icon-muted)]" />
              )}
              {review?.locked && (
                <span className="type-compact review-badge" data-tone="neutral">
                  已锁定
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="review-head-actions">
          {chapterMenu}
          {review && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  if (copyCloseTimerRef.current !== null) {
                    window.clearTimeout(copyCloseTimerRef.current);
                    copyCloseTimerRef.current = null;
                  }
                  setCopiedAction(null);
                  setActionsTrigger(actionsTrigger ? null : e.currentTarget);
                }}
                aria-label="更多审阅操作"
                aria-expanded={!!actionsTrigger}
                aria-haspopup="menu"
                className="review-icon-btn"
                data-active={!!actionsTrigger}
                style={
                  actionCopied ? { color: "var(--success-text)" } : undefined
                }
              >
                {actionCopied ? (
                  <IconCheck className="h-4 w-4" />
                ) : (
                  <IconMoreHorizontal className="size-4" />
                )}
              </button>
              {actionsTrigger && (
                <ActionMenu
                  anchor={actionsTrigger}
                  close={() => setActionsTrigger(null)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsTrigger(null);
                      setSettingsOpen(true);
                    }}
                    className="action-menu-item"
                  >
                    <IconSliders />
                    审阅设置
                  </button>
                  {review.locked && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleShowMarks();
                        setActionsTrigger(null);
                      }}
                      className="action-menu-item"
                    >
                      {showMarks ? <IconEyeOff /> : <IconEye />}
                      {showMarks ? "隐藏页面标注" : "显示页面标注"}
                    </button>
                  )}
                  {items.length > 0 && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={
                          !visibleItems.some((i) => i.resolution === "open")
                        }
                        data-copied={copiedAction === "ai" || undefined}
                        onClick={() =>
                          void copyInMenu(
                            "ai",
                            formatReviewForAI(
                              reportTitle,
                              displayTitle,
                              version,
                              visibleItems,
                            ),
                          )
                        }
                        className="action-menu-item"
                      >
                        {copiedAction === "ai" ? <IconCheck /> : <IconCopy />}
                        {copiedAction === "ai" ? "已复制" : "复制为 AI 提示"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        data-copied={copiedAction === "open-md" || undefined}
                        onClick={() => void handleExportMarkdown(true, false)}
                        className="action-menu-item"
                      >
                        {copiedAction === "open-md" ? (
                          <IconCheck />
                        ) : (
                          <IconCopy />
                        )}
                        {copiedAction === "open-md"
                          ? "已复制"
                          : "复制待处理清单"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        data-copied={copiedAction === "all-md" || undefined}
                        onClick={() => void handleExportMarkdown(false, false)}
                        className="action-menu-item"
                      >
                        {copiedAction === "all-md" ? (
                          <IconCheck />
                        ) : (
                          <IconCopy />
                        )}
                        {copiedAction === "all-md" ? "已复制" : "复制全部清单"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        data-copied={copiedAction === "receipt" || undefined}
                        onClick={() => void handleCopyReceipt()}
                        className="action-menu-item"
                      >
                        {copiedAction === "receipt" ? (
                          <IconCheck />
                        ) : (
                          <IconMessageSquare />
                        )}
                        {copiedAction === "receipt" ? "已复制" : "复制回复摘要"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleExportMarkdown(false, true)}
                        className="action-menu-item"
                      >
                        <IconDownload />
                        下载全部清单
                      </button>
                    </>
                  )}
                </ActionMenu>
              )}
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭审阅面板"
            className="btn-panel-nav"
          >
            <IconClose className="size-4" />
          </button>
        </div>
      </header>

      {comparing?.preview && (
        <section className="review-reference">
          <div className="flex items-center justify-between type-caption">
            <span>
              #{comparing.pinNumber} · v{comparing.preview.version}{" "}
              {comparing.preview.version !== version ? "· 请核对位置" : ""}
            </span>
            <button
              type="button"
              className="btn-action"
              onClick={() => setCompareId(null)}
            >
              结束对照
            </button>
          </div>
          <button
            type="button"
            className="block w-full cursor-zoom-in rounded-[var(--radius-control)] transition-opacity hover:opacity-85"
            onClick={() => setPreviewId(comparing.id)}
            aria-label="放大对照截图"
          >
            {/* oxlint-disable-next-line nextjs/no-img-element */}
            <img
              src={comparing.preview.url}
              draggable={false}
              alt="对照截图"
              className="w-full max-h-[28dvh] object-contain"
            />
          </button>
        </section>
      )}
      <div className="review-drawer-body">
        {/* 审阅总评（仅填写时展示） */}
        {review && (review.verdict !== "none" || review.summary) && (
          <div className="rounded-[var(--radius-panel)] bg-[var(--surface-sunken)] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <span
                className="type-compact review-badge"
                data-tone={REVIEW_VERDICT_META[review.verdict].tone}
              >
                {REVIEW_VERDICT_META[review.verdict].label}
              </span>
              {(canEdit || isOwner) && (
                <button
                  type="button"
                  onClick={() => setVerdictOpen(true)}
                  className="btn-action type-compact"
                >
                  编辑
                </button>
              )}
            </div>
            {review.summary && (
              <p className="mt-2 whitespace-pre-wrap type-body text-[var(--text-body)]">
                {review.summary}
              </p>
            )}
          </div>
        )}

        {/* 重新标定位置进行中提示 */}
        {reanchoringItemId &&
          canEdit &&
          (() => {
            const target = items.find((i) => i.id === reanchoringItemId);
            if (!target) return null;
            return (
              <div className="review-reanchor-banner" role="status">
                <span className="min-w-0 flex-1">
                  为 #{target.pinNumber} 重新标定：在左侧绘制或划选新位置
                </span>
                <button
                  type="button"
                  onClick={onCancelReanchor}
                  className="btn-pill-sm btn-pill-surface btn-pill-short"
                >
                  取消
                </button>
              </div>
            );
          })()}

        {bare && canEdit && !draftAnchor && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              onChangeDraftAnchor({ anchorType: "document", anchorPayload: {} })
            }
          >
            添加整篇批注
          </button>
        )}

        {/* 新建批注（章节 / 整篇或 bare 模式在侧栏输入；画布图形与划词由画布就近浮卡承载） */}
        {showSidebarComposer && draftAnchor && (
          <div className="review-composer">
            <p className="type-label text-[var(--text-primary)]">新建批注</p>

            {draftAnchor.anchorType === "text_quote" && (
              <p className="review-quote-excerpt line-clamp-2">
                {draftAnchor.anchorPayload.exact}
              </p>
            )}

            {(draftAnchor.anchorType === "section" ||
              draftAnchor.anchorType === "document") && (
              <SelectMenu<string>
                id="review-draft-scope"
                variant="panel"
                value={
                  draftAnchor.anchorType === "document"
                    ? "__doc__"
                    : String(draftAnchor.anchorPayload.sectionIndex)
                }
                options={[
                  { value: "__doc__", label: "整篇汇报" },
                  ...sections.map((s) => ({
                    value: String(s.sectionIndex),
                    label: s.sectionTitle,
                  })),
                ]}
                onChange={(v) => {
                  if (v === "__doc__") {
                    onChangeDraftAnchor({
                      anchorType: "document",
                      anchorPayload: {},
                    });
                  } else {
                    const sec = sections.find(
                      (s) => String(s.sectionIndex) === v,
                    );
                    if (sec) {
                      onChangeDraftAnchor({
                        anchorType: "section",
                        anchorPayload: {
                          sectionTitle: sec.sectionTitle,
                          sectionIndex: sec.sectionIndex,
                          elementId: sec.elementId,
                        },
                      });
                    }
                  }
                }}
              />
            )}

            <div className="review-editor">
              <textarea
                {...NO_AUTOFILL_INPUT_PROPS}
                ref={draftInputRef}
                aria-label="输入批注内容"
                aria-invalid={Boolean(draftError)}
                aria-describedby="review-draft-error"
                value={draftBody}
                disabled={submittingItem}
                maxLength={2000}
                onChange={(e) => {
                  onDraftBodyChange(e.target.value);
                  setDraftError("");
                }}
                onKeyDown={(e) => {
                  if (
                    !e.nativeEvent.isComposing &&
                    (e.metaKey || e.ctrlKey) &&
                    e.key === "Enter"
                  ) {
                    e.preventDefault();
                    void handleSaveDraft();
                  }
                }}
                placeholder="输入批注…"
                className="review-textarea"
              />
              <ReviewEditorActions
                busy={submittingItem}
                error={draftError}
                errorId="review-draft-error"
                onCancel={() => {
                  setDraftError("");
                  onCancelDraft();
                }}
                onSubmit={() => void handleSaveDraft()}
              />
            </div>
          </div>
        )}

        {older.length > 0 && !query.previous && (
          <div className="review-reanchor-banner">
            <span>旧版待处理 {older.length} 条</span>
            <button
              className="btn-action"
              onClick={() => {
                const next = {
                  ...initialQuery(isOwner),
                  order: query.order,
                  previous: true,
                };
                onStatusFilterChange("open");
                onQuery(next);
                const first = selectReviewItems(
                  items,
                  next,
                  "open",
                  version,
                )[0];
                if (first)
                  window.requestAnimationFrame(() => onSelectItem(first));
              }}
            >
              开始复核
            </button>
          </div>
        )}

        {/* 状态筛选 */}
        {items.length > 0 && (
          <SegmentedControl
            value={statusFilter}
            onChange={onStatusFilterChange}
            ariaLabel="按处理状态筛选"
            size="compact"
            className="review-segment"
            optionClassName="tabular-nums"
            options={[
              { value: "open", label: `待处理 ${openCount}` },
              { value: "resolved", label: `已解决 ${resolvedCount}` },
              ...(deferred > 0 || statusFilter === "wontfix"
                ? [{ value: "wontfix" as const, label: `暂不调整 ${deferred}` }]
                : []),
              { value: "all", label: `全部 ${items.length}` },
            ]}
          />
        )}

        {items.length > 0 &&
          (items.length > 1 || unread.size > 0 || filtering || filterOpen) && (
            <>
              <div className="review-navigation type-caption">
                <button
                  type="button"
                  aria-expanded={filterOpen}
                  onClick={() => setFilterOpen(!filterOpen)}
                  className="btn-action"
                >
                  <StableButtonLabel
                    active={
                      query.previous
                        ? "旧版复核"
                        : filtering
                          ? "已筛选"
                          : "筛选与排序"
                    }
                    states={["筛选与排序", "旧版复核", "已筛选"]}
                  />
                </button>
                {filtering && (
                  <button
                    type="button"
                    className="btn-action"
                    onClick={() =>
                      onQuery({ ...initialQuery(isOwner), order: query.order })
                    }
                  >
                    清除
                  </button>
                )}
                <div className="ml-auto flex items-center tabular-nums">
                  <button
                    type="button"
                    aria-label="上一条批注"
                    aria-keyshortcuts="["
                    disabled={!canStep}
                    onClick={() => onStep(-1)}
                    className="review-icon-btn"
                  >
                    <IconChevronLeft className="h-4 w-4" />
                  </button>
                  <span aria-live="polite">
                    {currentIndex < 0
                      ? "0 条"
                      : `${currentIndex + 1} / ${visibleItems.length}`}
                  </span>
                  <button
                    type="button"
                    aria-label="下一条批注"
                    aria-keyshortcuts="]"
                    disabled={!canStep}
                    onClick={() => onStep(1)}
                    className="review-icon-btn"
                  >
                    <IconChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {filterOpen && (
                <div className="grid gap-2">
                  <div className="flex items-center justify-between type-control">
                    连续审阅
                    <ToggleSwitch
                      label="连续审阅"
                      checked={continuous}
                      onChange={onContinuous}
                    />
                  </div>
                  <SearchField
                    variant="panel"
                    ariaLabel="搜索批注"
                    placeholder="搜索批注、原文或回复"
                    value={query.text}
                    onChange={(text) => onQuery({ ...query, text })}
                  />
                  {chapterNames.length > 1 && (
                    <SelectMenu
                      variant="panel"
                      active={Boolean(query.section)}
                      value={query.section}
                      options={[
                        { value: "", label: "所有章节" },
                        ...chapterNames.map((value) => {
                          const n = chapterCounts.get(value) ?? 0;
                          return { value, label: value + " · " + n };
                        }),
                      ]}
                      onChange={(section) => onQuery({ ...query, section })}
                    />
                  )}
                  <SegmentedControl
                    value={query.order}
                    onChange={(order) => onQuery({ ...query, order })}
                    ariaLabel="批注顺序"
                    size="compact"
                    className="review-segment"
                    options={[
                      { value: "document", label: "正文顺序" },
                      { value: "created", label: "创建顺序" },
                    ]}
                  />
                  {(unread.size > 0 || query.unread) && (
                    <button
                      type="button"
                      className="btn-action self-start"
                      aria-pressed={!!query.unread}
                      onClick={() =>
                        onQuery({
                          ...query,
                          previous: false,
                          unread: query.unread ? undefined : new Set(unread),
                        })
                      }
                    >
                      <StableButtonLabel
                        active={
                          query.unread ? "仅未读" : "只看未读 " + unread.size
                        }
                        states={["只看未读 " + Math.max(unread.size, 9), "仅未读"]}
                      />
                    </button>
                  )}
                </div>
              )}
            </>
          )}

        {/* 批注列表 */}
        {visibleItems.length === 0 ? (
          <div className="review-empty-card">
            <p className="type-caption text-[var(--text-secondary)]">
              {items.length === 0
                ? bare || !canEdit
                  ? "暂无批注"
                  : "在左侧标注或划选文字添加批注"
                : filtering
                  ? "没有匹配的批注"
                  : "暂无批注"}
            </p>
            {!bare && items.length === 0 && canEdit && !draftAnchor && (
              <button
                type="button"
                onClick={() =>
                  onChangeDraftAnchor({
                    anchorType: "document",
                    anchorPayload: {},
                  })
                }
                className="btn-secondary mt-4"
              >
                添加整篇批注
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {visibleItems.map((item, index) => {
              const meta = describeItemAnchor(item);
              const isResolved = item.resolution !== "open";
              const isActive = index === currentIndex;
              const isHovered = item.id === hoveredItemId;
              const isOrphaned =
                item.anchorType !== "document" && orphanedIds.has(item.id);
              const hasCamera = itemHasCameraView(item);
              const showOldVersion =
                Boolean(review) &&
                (review?.reportVersionNumber ?? item.versionNumber) >
                  item.versionNumber;
              const pinColor = REVIEW_DISPLAY_COLORS[reviewMarkColor(item)];
              const isEditing = editingItemId === item.id;
              const isReplying = replyingItemId === item.id;
              const menuOpen = itemTrigger?.id === item.id;
              return (
                <article
                  key={item.id}
                  ref={(node) => {
                    if (node) itemRefs.current.set(item.id, node);
                    else itemRefs.current.delete(item.id);
                  }}
                  aria-current={isActive ? "true" : undefined}
                  data-active={isActive}
                  data-hovered={isHovered ? "true" : undefined}
                  data-resolved={isResolved}
                  onMouseEnter={() => onHoverItem(item.id)}
                  onMouseLeave={() => onHoverItem(null)}
                  onClick={() => {
                    if (!isEditing) onSelectItem(item);
                  }}
                  className="review-item-card"
                >
                  {/* 顶部：编号 + 状态操作 */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span
                        className="type-pin review-pin-dot"
                        style={{ backgroundColor: pinColor }}
                      >
                        #{item.pinNumber}
                      </span>
                      {unread.has(item.id) && (
                        <span
                          role="img"
                          aria-label="未读"
                          className="review-unread-dot"
                        />
                      )}
                      {showOldVersion && (
                        <span
                          className="type-compact review-badge tabular-nums"
                          data-tone="neutral"
                        >
                          v{item.versionNumber}
                        </span>
                      )}
                      {isOrphaned && (
                        <span
                          className="type-compact review-badge"
                          data-tone="warning"
                        >
                          位置已变更
                        </span>
                      )}
                    </div>

                    {(canEdit || isOwner) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleResolution(item);
                        }}
                        className={
                          item.resolution === "resolved"
                            ? "review-resolved-pill"
                            : isActive || isHovered
                              ? "btn-pill-sm"
                              : "btn-pill-sm btn-pill-sunken"
                        }
                      >
                        <StableButtonLabel
                          className="gap-1"
                          active={
                            item.resolution === "wontfix" ? (
                              "暂不调整"
                            ) : isResolved ? (
                              <>
                                <IconCheck className="h-3.5 w-3.5" />
                                已解决
                              </>
                            ) : (
                              "标记解决"
                            )
                          }
                          states={[
                            "标记解决",
                            "暂不调整",
                            {
                              icon: <IconCheck className="h-3.5 w-3.5" />,
                              text: "已解决",
                            },
                          ]}
                        />
                      </button>
                    )}
                  </div>

                  <div className="type-caption text-[var(--text-secondary)]">
                    <p className="line-clamp-2 break-words">
                      {[
                        meta.section,
                        (item.anchorType === "annotation_shape" ||
                          (item.anchorType === "text_quote" &&
                            meta.location !== "划词批注")) &&
                          meta.location,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {(meta.quote || meta.nearbyText) && (
                      <p className="review-quote-excerpt line-clamp-2">
                        {meta.quote || meta.nearbyText}
                      </p>
                    )}
                  </div>

                  {item.preview && (
                    <details
                      className="type-caption text-[var(--accent-text)]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <summary className="btn-action type-control-sm w-fit cursor-pointer">
                        <IconChevronRight aria-hidden="true" className="size-3.5" />
                        局部截图 · v{item.preview.version}
                      </summary>
                      <button
                        type="button"
                        aria-label="放大局部截图"
                        className="mt-2 block w-full cursor-zoom-in rounded-[var(--radius-control)] transition-opacity hover:opacity-85"
                        onClick={() => setPreviewId(item.id)}
                      >
                        {/* 截图使用本地编码，不经过外部图片服务。 */}
                        {/* oxlint-disable-next-line nextjs/no-img-element */}
                        <img
                          src={item.preview.url}
                          draggable={false}
                          alt="标注时的局部截图"
                          className="w-full rounded-[var(--radius-control)]"
                        />
                      </button>
                    </details>
                  )}
                  {/* 批注正文或行内编辑 */}
                  {isEditing ? (
                    <div
                      className="review-editor"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <textarea
                        {...NO_AUTOFILL_INPUT_PROPS}
                        ref={editInputRef}
                        value={editBody}
                        aria-describedby="review-edit-error"
                        disabled={editSaving}
                        maxLength={2000}
                        onChange={(e) => {
                          setEditError("");
                          onEditBodyChange(e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (
                            !e.nativeEvent.isComposing &&
                            (e.metaKey || e.ctrlKey) &&
                            e.key === "Enter"
                          ) {
                            e.preventDefault();
                            void saveEdit(item);
                          } else if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            setEditError("");
                            onCancelEditItem();
                          }
                        }}
                        className="review-textarea"
                      />
                      <ReviewEditorActions
                        busy={editSaving}
                        error={editError}
                        errorId="review-edit-error"
                        onCancel={() => {
                          setEditError("");
                          onCancelEditItem();
                        }}
                        onSubmit={() => void saveEdit(item)}
                      />
                    </div>
                  ) : item.body ? (
                    <p className="whitespace-pre-wrap break-words type-body text-[var(--text-body)]">
                      {item.body}
                    </p>
                  ) : null}

                  {/* 底部：姓名 · 时间 + 行内操作 */}
                  <div
                    className="flex items-center justify-between gap-2 pt-0.5 type-caption text-[var(--text-secondary)]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="truncate tabular-nums">
                      {item.createdByName} · {formatReviewTime(item.createdAt)}
                    </span>

                    <div className="flex shrink-0 items-center gap-1">
                      {isOrphaned &&
                        canEdit &&
                        item.anchorType !== "document" && (
                          <button
                            type="button"
                            onClick={() => onStartReanchor(item)}
                            className="btn-action type-compact"
                          >
                            重新标定
                          </button>
                        )}
                      {isActive && hasCamera && !isOrphaned && (
                        <button
                          type="button"
                          onClick={() => onRestoreCameraView(item)}
                          className="btn-action type-compact"
                        >
                          还原视角
                        </button>
                      )}
                      {(canEdit || isOwner) && (
                        <button
                          type="button"
                          aria-expanded={isReplying}
                          aria-controls={isReplying ? "review-reply-input" : undefined}
                          disabled={replySaving}
                          onClick={() => {
                            if (isReplying && !replyBody.trim()) {
                              setReplyError("");
                              onReplyChange(null);
                              return;
                            }
                            if (!isReplying) {
                              setReplyError("");
                              onReplyChange({ itemId: item.id, body: "" });
                            } else {
                              replyInputRef.current?.focus();
                            }
                          }}
                          className="btn-action type-compact"
                        >
                          <StableButtonLabel
                            active={isReplying ? "回复中" : "回复"}
                            states={["回复", "回复中"]}
                          />
                        </button>
                      )}
                      <div className="relative">
                        <button
                          type="button"
                          aria-label={`批注 #${item.pinNumber} 更多操作`}
                          aria-expanded={menuOpen}
                          aria-haspopup="menu"
                          onClick={(e) => {
                            setItemCopiedKey(null);
                            setItemTrigger(
                              menuOpen
                                ? null
                                : {
                                    id: item.id,
                                    node: e.currentTarget,
                                  },
                            );
                          }}
                          className="review-icon-btn review-icon-sm"
                        >
                          <IconMoreHorizontal className="h-4 w-4" />
                        </button>
                        {menuOpen && (
                          <ActionMenu
                            anchor={itemTrigger.node}
                            close={() => setItemTrigger(null)}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              className="action-menu-item"
                              onClick={() => {
                                setItemTrigger(null);
                                setHistoryId(item.id);
                              }}
                            >
                              <IconClock />
                              变更记录
                            </button>
                            {review && (
                              <button
                                type="button"
                                role="menuitem"
                                data-copied={
                                  itemCopiedKey === `link:${item.id}` ||
                                  undefined
                                }
                                onClick={() =>
                                  void copyInItemMenu(
                                    `link:${item.id}`,
                                    readingLink(location.href, {
                                      review: review.code,
                                      annotation: item.id,
                                    }),
                                  )
                                }
                                className="action-menu-item"
                              >
                                {itemCopiedKey === `link:${item.id}` ? (
                                  <IconCheck />
                                ) : (
                                  <IconLink />
                                )}
                                {itemCopiedKey === `link:${item.id}`
                                  ? "已复制"
                                  : "复制批注链接"}
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              data-copied={
                                itemCopiedKey === `md:${item.id}` || undefined
                              }
                              onClick={() =>
                                void copyInItemMenu(
                                  `md:${item.id}`,
                                  formatSingleItemMarkdown({
                                    reportTitle,
                                    reviewTitle: displayTitle,
                                    item,
                                  }),
                                )
                              }
                              className="action-menu-item"
                            >
                              {itemCopiedKey === `md:${item.id}` ? (
                                <IconCheck />
                              ) : (
                                <IconCopy />
                              )}
                              {itemCopiedKey === `md:${item.id}`
                                ? "已复制"
                                : "复制修订内容"}
                            </button>
                            {(canEdit || isOwner) && !isResolved && (
                              <button
                                type="button"
                                role="menuitem"
                                className="action-menu-item"
                                onClick={() => {
                                  setItemTrigger(null);
                                  void toggleResolution(item, true);
                                }}
                              >
                                <IconClose />
                                暂不调整
                              </button>
                            )}
                            {canEdit && (
                              <>
                                {!bare &&
                                  !isOrphaned &&
                                  item.anchorType !== "document" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="action-menu-item"
                                      onClick={() => {
                                        setItemTrigger(null);
                                        onStartReanchor(item);
                                      }}
                                    >
                                      <IconPin />
                                      重新标定
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setItemTrigger(null);
                                    onStartEditItem(item);
                                  }}
                                  className="action-menu-item"
                                >
                                  <IconEdit />
                                  编辑批注
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setItemTrigger(null);
                                    if (item.replies.length > 0) {
                                      setDeleteTarget(item);
                                    } else {
                                      onScheduleDeleteItem(codeOf(), item);
                                    }
                                  }}
                                  className="action-menu-item"
                                  data-tone="danger"
                                >
                                  <IconTrash />
                                  删除批注
                                </button>
                              </>
                            )}
                          </ActionMenu>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 回复列表 */}
                  {item.replies.length > 0 && (
                    <div
                      className="review-reply-list"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.replies.length > 2 && !query.text.trim() && (
                        <button
                          type="button"
                          className="btn-action type-compact"
                          aria-expanded={expanded.has(item.id)}
                          onClick={() =>
                            setExpanded((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            })
                          }
                        >
                          {expanded.has(item.id)
                            ? "收起回复"
                            : `查看全部 ${item.replies.length} 条回复`}
                        </button>
                      )}
                      {(item.replies.length > 2 &&
                      !expanded.has(item.id) &&
                      !query.text.trim()
                        ? item.replies.slice(-1)
                        : item.replies
                      ).map((reply) => (
                        <div key={reply.id} className="review-reply-row">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate type-caption tabular-nums text-[var(--text-secondary)]">
                              <strong className="font-medium text-[var(--text-primary)]">
                                {reply.authorName}
                              </strong>
                              {" · "}
                              {formatReviewTime(reply.createdAt)}
                            </span>
                            {(canEdit || isOwner) && (
                              <button
                                type="button"
                                aria-label="删除回复"
                                onClick={() =>
                                  void onDeleteReply(
                                    codeOf(),
                                    item.id,
                                    reply.id,
                                  ).then((err) => {
                                    if (err) toast.error(err);
                                  })
                                }
                                className="review-icon-btn review-icon-xs review-icon-danger"
                              >
                                <IconClose className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap break-words type-caption text-[var(--text-primary)]">
                            {reply.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 回复输入框 */}
                  {isReplying && (
                    <div
                      className="review-editor pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <textarea
                        {...NO_AUTOFILL_INPUT_PROPS}
                        ref={replyInputRef}
                        id="review-reply-input"
                        value={replyBody}
                        aria-describedby="review-reply-error"
                        disabled={replySaving}
                        maxLength={2000}
                        rows={2}
                        onChange={(e) => {
                          setReplyError("");
                          onReplyChange({
                            itemId: item.id,
                            body: e.target.value,
                          });
                        }}
                        onKeyDown={(e) => {
                          if (
                            !e.nativeEvent.isComposing &&
                            (e.metaKey || e.ctrlKey) &&
                            e.key === "Enter"
                          ) {
                            e.preventDefault();
                            void submitReply(item);
                          }
                        }}
                        placeholder="输入回复…"
                        className="review-textarea"
                      />
                      <ReviewEditorActions
                        reply
                        busy={replySaving}
                        error={replyError}
                        errorId="review-reply-error"
                        disabled={!replyBody.trim()}
                        onCancel={() => {
                          setReplyError("");
                          onReplyChange(null);
                        }}
                        onSubmit={() => void submitReply(item)}
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* 底部审阅交回闭环栏：填写结论 + 一键复制审阅链接 */}
      {review && (
        <footer className="review-drawer-foot">
          {(canEdit || isOwner) && (
            <button
              type="button"
              onClick={() => setVerdictOpen(true)}
              className="btn-pill flex-1"
            >
              {review.verdict === "none" && !review.summary
                ? "填写结论"
                : "修改结论"}
            </button>
          )}
          <CopyPillButton
            text={() => readingLink(location.href, { review: review.code })}
            label="复制审阅链接"
            onCopyError={() =>
              toast.error(REVIEW_CLIENT_FALLBACK_COPY.copyFailed)
            }
            className="btn-pill-primary flex-1"
          />
        </footer>
      )}

      {previewItem?.preview && (
        <Modal
          open
          wide
          title={`批注 #${previewItem.pinNumber} · 局部截图 · v${previewItem.preview.version}`}
          onClose={() => setPreviewId(null)}
        >
          {/* oxlint-disable-next-line nextjs/no-img-element */}
          <img
            src={previewItem.preview.url}
            draggable={false}
            alt="局部截图大图"
            className="mx-auto max-h-[62dvh] w-full object-contain"
          />
          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setCompareId(previewItem.id);
                setPreviewId(null);
                requestAnimationFrame(() => onCompare(previewItem));
              }}
            >
              对照原文
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setCompareId(null);
                setPreviewId(null);
                requestAnimationFrame(() => onSelectItem(previewItem));
              }}
            >
              查看原文
            </button>
          </div>
        </Modal>
      )}

      {historyItem && (
        <Modal
          open
          onClose={() => setHistoryId(null)}
          title={`批注 #${historyItem.pinNumber} · 变更记录`}
        >
          <ol className="grid gap-3 type-control">
            {[...(historyItem.changes ?? [])].reverse().map((entry, i) => (
              <li
                key={i}
                className="flex flex-wrap items-baseline justify-between gap-2"
              >
                <span>
                  {entry.role === "owner" ? "作者" : "审阅人"} ·{" "}
                  {entry.actions
                    .map((action) => changeLabels[action])
                    .join("、")}
                </span>
                <time
                  className="type-caption text-[var(--text-secondary)]"
                  dateTime={entry.at}
                >
                  {formatReviewTime(entry.at)}
                </time>
              </li>
            ))}
            <li className="flex flex-wrap items-baseline justify-between gap-2">
              <span>{historyItem.createdByName} · 创建批注</span>
              <time
                className="type-caption text-[var(--text-secondary)]"
                dateTime={historyItem.createdAt}
              >
                {formatReviewTime(historyItem.createdAt)}
              </time>
            </li>
          </ol>
        </Modal>
      )}

      {/* 含回复批注的删除确认弹窗 */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deletingItem) setDeleteTarget(null);
        }}
        title="删除批注"
        busy={deletingItem}
      >
        <p className="type-body text-[var(--text-secondary)]">
          批注 #{deleteTarget?.pinNumber} 下有{" "}
          {deleteTarget?.replies.length ?? 0} 条回复，删除后无法恢复。
        </p>
        <div className="modal-actions">
          <button
            type="button"
            disabled={deletingItem}
            onClick={() => setDeleteTarget(null)}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            disabled={deletingItem}
            onClick={() => void confirmDeleteItem()}
            className="btn-danger"
          >
            <StableButtonLabel
              active={deletingItem ? "删除中…" : "确认删除"}
              states={["确认删除", "删除中…"]}
            />
          </button>
        </div>
      </Modal>

      {/* 审阅结论与总评弹窗 */}
      {review && verdictOpen && (
        <ReviewVerdictModal
          open={verdictOpen}
          review={review}
          saving={metaSaving}
          onClose={() => setVerdictOpen(false)}
          onSave={async (payload) => {
            setMetaSaving(true);
            const err = await onUpdateReviewMeta(payload);
            setMetaSaving(false);
            return err;
          }}
        />
      )}

      {/* 审阅记录设置弹窗 */}
      {review && settingsOpen && (
        <ReviewSettingsModal
          open={settingsOpen}
          review={review}
          isOwner={isOwner}
          saving={metaSaving}
          deleting={reviewDeleting}
          onClose={() => setSettingsOpen(false)}
          onSave={async (payload) => {
            setMetaSaving(true);
            const err = await onUpdateReviewMeta(payload);
            setMetaSaving(false);
            return err;
          }}
          onDelete={async () => {
            setReviewDeleting(true);
            const err = await onDeleteReview();
            setReviewDeleting(false);
            return err;
          }}
        />
      )}
    </>
  );
}
