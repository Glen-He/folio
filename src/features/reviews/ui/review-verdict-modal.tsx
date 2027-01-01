"use client";

import { Choice, ChoiceGroup } from "@/shared/ui/choice-group";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { useState } from "react";
import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import {
  REVIEW_VERDICT_META,
  type ReviewDetailView,
  type ReviewVerdict,
} from "@/features/reviews/review-types";

const VERDICT_CHOICES: readonly ReviewVerdict[] = [
  "approved",
  "changes_requested",
  "commented",
];

/** 审阅结论与总评弹窗：独立于密码/锁定等技术设置，便于审阅人快速定调并交回作者。 */
export function ReviewVerdictModal({
  open,
  review,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  review: ReviewDetailView;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    verdict: ReviewVerdict;
    summary: string;
  }) => Promise<string | null>;
}) {
  const [verdict, setVerdict] = useState<ReviewVerdict>(review.verdict);
  const [summary, setSummary] = useState(review.summary);
  const [error, setError] = useState("");

  async function handleSave() {
    const cleanSummary = summary.trim();
    if (cleanSummary.length > 2000) {
      setError("审阅总评不能超过 2000 字");
      return;
    }
    setError("");
    const err = await onSave({ verdict, summary: cleanSummary });
    if (err) {
      setError(err);
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="审阅结论"
      busy={saving}
      dirty={verdict !== review.verdict || summary !== review.summary}
    >
      <div className="review-verdict-form flex flex-col gap-4">
        <ChoiceGroup<ReviewVerdict>
          className="review-verdict-group"
          aria-label="选择审阅结论"
          disabled={saving}
          value={verdict === "none" ? null : verdict}
          onChange={setVerdict}
          onReselect={() => setVerdict("none")}
        >
          {VERDICT_CHOICES.map((choice) => (
            <Choice
              key={choice}
              value={choice}
              data-tone={REVIEW_VERDICT_META[choice].tone}
              className="review-verdict-pill"
            >
              {REVIEW_VERDICT_META[choice].label}
            </Choice>
          ))}
        </ChoiceGroup>

        <div>
          <label
            htmlFor="review-verdict-summary"
            className="mb-1.5 block type-label text-[var(--text-primary)]"
          >
            审阅总评
          </label>
          <textarea
            {...NO_AUTOFILL_INPUT_PROPS}
            id="review-verdict-summary"
            rows={4}
            maxLength={2000}
            value={summary}
            disabled={saving}
            onChange={(e) => {
              setSummary(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSave();
              }
            }}
            placeholder="补充整体意见或修订重点（可选）…"
            className="review-textarea"
          />
        </div>

        <p role="alert" className="field-error">
          {error}
        </p>

        <div className="modal-actions">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="btn-primary"
          >
            <StableButtonLabel
              active={saving ? "保存中…" : "保存"}
              states={["保存", "保存中…"]}
            />
          </button>
        </div>
      </div>
    </Modal>
  );
}
