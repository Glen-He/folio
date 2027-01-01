"use client";

import { useState } from "react";
import { IconChevronLeft, IconClose, IconLock } from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { postUnlockReview } from "@/features/reviews/review-client";
import type {
  ReviewDetailView,
  ReviewSummaryView,
} from "@/features/reviews/review-types";
import { useLatestRequest } from "@/shared/use-latest-request";
import { normalizePasscodeInput } from "./review-passcode";

/** 加密审阅记录的 4 位密码解锁面板（样式与全站分享密码门保持一致）。 */
export function ReviewUnlockPanel({
  accessToken,
  review,
  onBack,
  onClose,
  onUnlocked,
}: {
  accessToken: string;
  review: ReviewSummaryView;
  onBack: () => void;
  onClose: () => void;
  onUnlocked: (detail: ReviewDetailView) => void;
}) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { start } = useLatestRequest();

  async function handleSubmit() {
    if (loading || passcode.length !== 4) return;
    setLoading(true);
    setError("");
    const signal = start();
    const res = await postUnlockReview(accessToken, review.code, passcode, signal);
    if (signal.aborted) return;
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onUnlocked(res.data.review);
  }

  return (
    <>
      <header className="review-drawer-head">
        <div className="review-drawer-title-group">
          <button
            type="button"
            onClick={onBack}
            aria-label="返回审阅列表"
            className="btn-panel-nav"
          >
            <IconChevronLeft className="size-4" />
          </button>
          <h2 className="review-drawer-title">{review.title}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭审阅面板"
          className="btn-panel-nav"
        >
          <IconClose className="size-4" />
        </button>
      </header>

      <div className="review-drawer-body">
        <div className="my-auto w-full py-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <IconLock className="h-6 w-6" />
          </div>
          <h3 className="type-card-title text-[var(--text-primary)]">
            输入 4 位密码
          </h3>

          <input
            type="text"
            value={passcode}
            readOnly={loading}
            onChange={(e) => {
              setPasscode(normalizePasscodeInput(e.target.value));
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) void handleSubmit();
            }}
            placeholder="4 位密码"
            maxLength={4}
            autoCapitalize="characters"
            {...NO_AUTOFILL_INPUT_PROPS}
            aria-label="审阅记录 4 位密码"
            aria-invalid={Boolean(error)}
            className={`input mt-5 text-center tabular-nums tracking-[0.24em] placeholder:tracking-normal ${error ? "input-error" : ""}`}
          />
          <p role="alert" className="mt-2 text-center field-error">
            {error}
          </p>

          <button
            type="button"
            disabled={loading || passcode.length !== 4}
            onClick={() => void handleSubmit()}
            className="btn-primary mt-3 w-full"
          >
            {loading ? "验证中…" : "解锁审阅记录"}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary mt-2.5 w-full"
          >
            返回审阅列表
          </button>
        </div>
      </div>
    </>
  );
}
