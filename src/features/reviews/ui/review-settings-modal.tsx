"use client";

import { useState } from "react";
import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { ToggleSwitch } from "@/shared/ui/toggle-switch";
import type { ReviewDetailView } from "@/features/reviews/review-types";
import {
  ReviewPasscodeRow,
  passcodeError,
  type ReviewPasscodeDraft,
} from "./review-passcode-row";

/** 审阅记录设置弹窗：管理姓名、4 位密码、归档锁定、可见性与删除（零高度跳动）。 */
export function ReviewSettingsModal({
  open,
  review,
  isOwner,
  saving,
  deleting,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  review: ReviewDetailView;
  isOwner: boolean;
  saving: boolean;
  deleting: boolean;
  onClose: () => void;
  onSave: (payload: {
    title?: string;
    passcode?: string | null;
    locked?: boolean;
    ownerOnly?: boolean;
  }) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}) {
  const [title, setTitle] = useState(review.title);
  const initialPasscode = review.hasPassword ? undefined : null;
  const [passcode, setPasscode] =
    useState<ReviewPasscodeDraft>(initialPasscode);
  const [locked, setLocked] = useState(review.locked);
  const [ownerOnly, setOwnerOnly] = useState(review.ownerOnly);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  const busy = saving || deleting;

  async function handleSave() {
    const cleanTitle = title.trim();
    if (!cleanTitle || cleanTitle.length > 40) {
      setError("审阅人姓名需为 1–40 字");
      return;
    }

    const invalid = passcodeError(passcode);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload: {
      title?: string;
      passcode?: string | null;
      locked?: boolean;
      ownerOnly?: boolean;
    } = {};

    if (cleanTitle !== review.title) payload.title = cleanTitle;
    if (locked !== review.locked) payload.locked = locked;
    if (isOwner && ownerOnly !== review.ownerOnly)
      payload.ownerOnly = ownerOnly;
    if (passcode !== initialPasscode) payload.passcode = passcode;

    setError("");
    const err = await onSave(payload);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  }

  async function handleDelete() {
    setError("");
    const err = await onDelete();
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
      title="审阅设置"
      busy={busy}
      dirty={
        title !== review.title ||
        locked !== review.locked ||
        passcode !== initialPasscode ||
        ownerOnly !== review.ownerOnly
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <label
            htmlFor="review-set-title"
            className="mb-1.5 block type-label text-[var(--text-primary)]"
          >
            审阅人姓名
          </label>
          <input
            id="review-set-title"
            type="text"
            {...NO_AUTOFILL_INPUT_PROPS}
            maxLength={40}
            value={title}
            disabled={busy}
            onChange={(e) => {
              setTitle(e.target.value);
              setError("");
            }}
            aria-invalid={Boolean(error && !title.trim())}
            className={`input ${error && !title.trim() ? "input-error" : ""}`}
          />
        </div>

        <ReviewPasscodeRow
          value={passcode}
          hasPassword={review.hasPassword}
          disabled={busy}
          onChange={(value) => {
            setPasscode(value);
            setError("");
          }}
        />

        <div className="review-option-row">
          <span className="type-label text-[var(--text-primary)]">
            归档锁定
          </span>
          <ToggleSwitch
            checked={locked}
            disabled={busy}
            label="归档锁定"
            onChange={setLocked}
          />
        </div>

        {isOwner && (
          <div className="review-option-row">
            <span className="type-label text-[var(--text-primary)]">
              仅自己可见
            </span>
            <ToggleSwitch
              checked={ownerOnly}
              disabled={busy}
              label="仅自己可见"
              onChange={setOwnerOnly}
            />
          </div>
        )}

        <p role="alert" className="field-error">
          {error}
        </p>

        {/* 底栏固定单行，避免点击删除确认时高度变化 */}
        <div className="review-settings-actions">
          {!confirmDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="btn-action-danger"
            >
              删除记录
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
                className="btn-pill-sm-danger"
              >
                <StableButtonLabel
                  active={deleting ? "删除中…" : "确认删除"}
                  states={["确认删除", "删除中…"]}
                />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
                className="btn-pill-sm"
              >
                取消
              </button>
            </div>
          )}
          <div className="flex items-center gap-2" hidden={confirmDelete}>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="btn-secondary"
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy}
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
      </div>
    </Modal>
  );
}
