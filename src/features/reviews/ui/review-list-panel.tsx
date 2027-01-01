"use client";

import { reviewLabel } from "./review-label";
import { useState } from "react";
import { toast } from "sonner";
import { CopyPillButton } from "@/shared/ui/copy-feedback-button";
import {
  IconChevronRight,
  IconClose,
  IconLock,
  IconMessageSquare,
  IconPlus,
} from "@/shared/ui/icons";
import { Modal } from "@/shared/ui/modal/modal";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { ToggleSwitch } from "@/shared/ui/toggle-switch";
import { REVIEW_CLIENT_FALLBACK_COPY } from "@/features/reviews/review-errors";
import {
  REVIEW_VERDICT_META,
  type ReviewSummaryView,
} from "@/features/reviews/review-types";
import { readingLink } from "./reading-link";
import { formatReviewTime } from "./review-format-time";
import {
  ReviewPasscodeRow,
  passcodeError,
  type ReviewPasscodeDraft,
} from "./review-passcode-row";

export type PendingReviewDraftConfig = {
  title: string;
  passcode: string;
  ownerOnly: boolean;
};

/** 审阅记录列表面板：浏览全部记录、开启新建审阅、原位复制单条记录直达链接。 */
export function ReviewListPanel({
  reviews,
  seenMap,
  loading,
  error,
  isOwner,
  defaultReviewerName = "",
  onQueue,
  onReload,
  onSelectReview,
  onOpenCreate,
  onStartNewReview,
  onClose,
}: {
  reviews: ReviewSummaryView[];
  seenMap: Record<string, number>;
  loading: boolean;
  error: string;
  isOwner: boolean;
  defaultReviewerName?: string;
  onQueue: () => void;
  onReload: () => void;
  onSelectReview: (review: ReviewSummaryView) => void;
  onOpenCreate: () => void;
  onStartNewReview: (config: PendingReviewDraftConfig) => void;
  onClose: () => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [passcode, setPasscode] = useState<ReviewPasscodeDraft>(null);
  const [ownerOnly, setOwnerOnly] = useState(false);
  const [formError, setFormError] = useState("");

  function openCreateModal() {
    onOpenCreate();
    setTitle(defaultReviewerName);
    setPasscode(null);
    setOwnerOnly(false);
    setFormError("");
    setCreateOpen(true);
  }

  function handleConfirmCreate() {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError("请输入审阅人姓名");
      return;
    }
    if (cleanTitle.length > 40) {
      setFormError("姓名不能超过 40 字");
      return;
    }
    const invalid = passcodeError(passcode);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setCreateOpen(false);
    onStartNewReview({
      title: cleanTitle,
      passcode: passcode ?? "",
      ownerOnly: isOwner && ownerOnly,
    });
  }

  return (
    <>
      <header className="review-drawer-head">
        <div className="review-drawer-title-group">
          <h2 className="review-drawer-title">审阅记录</h2>
          {reviews.length > 0 && (
            <span
              className="type-compact review-badge tabular-nums"
              data-tone="neutral"
            >
              {reviews.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-pill-primary"
          >
            <IconPlus className="h-[14px] w-[14px]" />
            新建审阅
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭审阅面板"
            className="btn-panel-nav"
          >
            <IconClose className="h-[16px] w-[16px]" />
          </button>
        </div>
      </header>

      <div className="review-drawer-body">
        {!loading &&
          !error &&
          reviews.some((r) => r.unlocked && r.openCount > 0) && (
            <button
              type="button"
              className="btn-action w-full justify-between"
              onClick={onQueue}
            >
              全部待处理{" "}
              {reviews.reduce((n, r) => n + (r.unlocked ? r.openCount : 0), 0)}
              <IconChevronRight className="size-4" />
            </button>
          )}
        {loading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[88px] animate-pulse rounded-[var(--radius-panel)] bg-[var(--surface-sunken)]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="review-empty-card">
            <p className="type-body text-[var(--danger-text)]">{error}</p>
            <button
              type="button"
              onClick={onReload}
              className="btn-secondary mt-3"
            >
              重新加载
            </button>
          </div>
        ) : reviews.length === 0 ? (
          <div className="review-empty-card">
            <IconMessageSquare
              strokeWidth={1.5}
              className="mx-auto h-9 w-9 text-[var(--icon-muted)]"
            />
            <p className="mt-3 type-subtitle text-[var(--text-primary)]">
              暂无审阅记录
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {reviews.map((item) => {
              const verdictMeta = REVIEW_VERDICT_META[item.verdict];
              const lastSeen = seenMap[item.code];
              const updatedMs = Date.parse(item.updatedAt);
              const hasUnread =
                item.itemCount > 0 &&
                Number.isFinite(updatedMs) &&
                (lastSeen === undefined || updatedMs > lastSeen + 1000);
              return (
                <article key={item.id} className="review-list-card">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectReview(item)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {hasUnread && (
                          <span
                            className="review-unread-dot"
                            aria-label="有新动态"
                          />
                        )}
                        <span className="type-subtitle min-w-0 break-words text-[var(--text-primary)]">
                          {reviewLabel(item, reviews)}
                        </span>
                        {item.hasPassword && (
                          <span
                            className="type-compact review-badge"
                            data-tone="neutral"
                          >
                            <IconLock className="h-3 w-3" />
                            {isOwner
                              ? "已加密"
                              : item.unlocked
                                ? "已解锁"
                                : "需密码"}
                          </span>
                        )}
                        {item.ownerOnly && (
                          <span
                            className="type-compact review-badge"
                            data-tone="accent"
                          >
                            仅自己
                          </span>
                        )}
                        {item.locked && (
                          <span
                            className="type-compact review-badge"
                            data-tone="neutral"
                          >
                            已归档
                          </span>
                        )}
                        {item.verdict !== "none" && (
                          <span
                            className="type-compact review-badge"
                            data-tone={verdictMeta.tone}
                          >
                            {verdictMeta.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 type-caption tabular-nums text-[var(--text-secondary)]">
                        <span className="inline-flex flex-wrap gap-x-2">
                          {item.itemCount === 0 ? (
                            "暂无批注"
                          ) : (
                            <>
                              {item.openCount > 0 && (
                                <span className="whitespace-nowrap">
                                  {item.openCount} 条待处理
                                </span>
                              )}
                              <span className="whitespace-nowrap">
                                {item.openCount ? "已处理" : "已完成"}{" "}
                                {item.itemCount - item.openCount}/
                                {item.itemCount}
                              </span>
                              {item.itemCount >
                                item.openCount + item.resolvedCount && (
                                <span className="whitespace-nowrap">
                                  暂不调整{" "}
                                  {item.itemCount -
                                    item.openCount -
                                    item.resolvedCount}{" "}
                                  条
                                </span>
                              )}
                            </>
                          )}
                        </span>
                        <time
                          className="block whitespace-nowrap"
                          dateTime={item.updatedAt}
                        >
                          {formatReviewTime(item.updatedAt)}
                        </time>
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <CopyPillButton
                        text={() => readingLink(location.href, { review: item.code })}
                        label="复制链接"
                        onCopyError={() =>
                          toast.error(REVIEW_CLIENT_FALLBACK_COPY.copyFailed)
                        }
                        className="btn-pill-sm btn-pill-sunken"
                      />
                      <button
                        type="button"
                        aria-label={`进入「${reviewLabel(item, reviews)}」`}
                        onClick={() => onSelectReview(item)}
                        className="review-icon-btn review-icon-sm"
                      >
                        <IconChevronRight className="h-[16px] w-[16px]" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        dirty={title !== defaultReviewerName || passcode !== null || ownerOnly}
        onClose={() => setCreateOpen(false)}
        title="新建审阅记录"
      >
        <div className="flex flex-col gap-4">
          <div>
            <label
              htmlFor="review-create-title"
              className="mb-1.5 block type-label text-[var(--text-primary)]"
            >
              审阅人姓名
              <span className="ml-0.5 text-[var(--danger-text)]">*</span>
            </label>
            <input
              id="review-create-title"
              type="text"
              {...NO_AUTOFILL_INPUT_PROPS}
              maxLength={40}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setFormError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) handleConfirmCreate();
              }}
              placeholder="例如：陈明、林静"
              aria-invalid={Boolean(formError && !title.trim())}
              className={`input ${formError && !title.trim() ? "input-error" : ""}`}
            />
          </div>

          <ReviewPasscodeRow
            value={passcode}
            onChange={(value) => {
              setPasscode(value);
              setFormError("");
            }}
          />

          {isOwner && (
            <div className="review-option-row">
              <span className="type-label text-[var(--text-primary)]">
                仅自己可见
              </span>
              <ToggleSwitch
                checked={ownerOnly}
                label="仅自己可见"
                onChange={setOwnerOnly}
              />
            </div>
          )}

          <p role="alert" className="field-message">
            {formError}
          </p>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            onClick={() => setCreateOpen(false)}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!title.trim()}
            onClick={handleConfirmCreate}
            className="btn-primary"
          >
            开始审阅
          </button>
        </div>
      </Modal>
    </>
  );
}
