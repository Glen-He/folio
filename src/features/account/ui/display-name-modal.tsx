"use client";

import { useId, useRef, useState } from "react";
import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import {
  MAX_DISPLAY_NAME_LENGTH,
  countDisplayNameChars,
  validateDisplayName,
} from "@/features/account/profile-display";

// 昵称编辑弹窗：带中文输入法组合态保护、实时字数统计与脏表单提示。
export function DisplayNameModal({
  open,
  onClose,
  initialName,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initialName: string | null;
  onSaved: (nextName: string) => void;
}) {
  const baseline = initialName ?? "";
  const [draft, setDraft] = useState(baseline);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const composing = useRef(false);
  const inputId = useId();
  const feedbackId = useId();

  function closeModal() {
    if (saving) return;
    setDraft(initialName ?? "");
    setError("");
    onClose();
  }

  const trimmed = draft.trim();
  const count = countDisplayNameChars(trimmed);
  const dirty = trimmed !== baseline.trim();
  const validation = trimmed ? validateDisplayName(draft) : null;
  const canSave =
    !saving &&
    dirty &&
    validation !== null &&
    validation.ok;

  async function handleSubmit() {
    if (saving) return;
    const check = validateDisplayName(draft);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (check.value === baseline.trim()) {
      onClose();
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: check.value }),
      });
      const data = (await response.json().catch(() => null)) as
        | { name?: string; error?: string }
        | null;
      if (!response.ok || !data?.name) {
        setError(data?.error ?? "昵称保存失败，请重试");
        return;
      }
      onSaved(data.name);
      setDraft(data.name);
      setError("");
      onClose();
    } catch {
      setError("网络异常，请重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="修改昵称"
      busy={saving}
      dirty={dirty}
    >
      <form
        noValidate
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          // 组词确认和取消交给输入法，不触发表单提交或关闭弹窗
          if (
            (event.key === "Enter" || event.key === "Escape") &&
            (composing.current ||
              event.nativeEvent.isComposing ||
              event.nativeEvent.keyCode === 229)
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (composing.current) return;
          void handleSubmit();
        }}
      >
        <label
          htmlFor={inputId}
          className="mb-2 block type-label text-[var(--text-primary)]"
        >
          昵称
        </label>
        <input
          id={inputId}
          type="text"
          {...NO_AUTOFILL_INPUT_PROPS}
          spellCheck={false}
          maxLength={64}
          placeholder="输入你的昵称或姓名"
          aria-invalid={Boolean(error || (validation && !validation.ok))}
          aria-describedby={feedbackId}
          disabled={saving}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (error) setError("");
          }}
          className={`input ${
            error || (validation && !validation.ok) ? "input-error" : ""
          }`}
        />

        <div
          id={feedbackId}
          className="mt-2 flex min-h-[var(--line-height-caption)] items-center justify-between gap-3 type-caption"
        >
          <span
            role={error || (validation && !validation.ok) ? "alert" : undefined}
            className="text-[var(--danger-text)]"
          >
            {error || (validation && !validation.ok ? validation.error : "")}
          </span>
          <span
            className={`shrink-0 tabular-nums ${
              count > MAX_DISPLAY_NAME_LENGTH
                ? "text-[var(--danger-text)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {count}/{MAX_DISPLAY_NAME_LENGTH}
          </span>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            disabled={saving}
            onClick={closeModal}
            className="btn-secondary"
          >
            取消
          </button>
          <button type="submit" disabled={!canSave} className="btn-primary">
            <StableButtonLabel
              active={saving ? "保存中…" : "保存"}
              states={["保存", "保存中…"]}
            />
          </button>
        </div>
      </form>
    </Modal>
  );
}
