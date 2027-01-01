"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CopyIconButton } from "@/shared/ui/copy-feedback-button";
import { Modal } from "@/shared/ui/modal/modal";
import { OtpCodeInput } from "@/shared/ui/otp-code-input";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { requestReportDeletion } from "./report-client";

/** 两个入口共用一次确认会话，仅在打开时挂载。验证码用于防误操作，权限仍由服务端判断。 */
export function DeleteReportDialog({
  slug, children, onClose, onDeleted,
}: {
  slug: string;
  children: ReactNode;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const [code] = useState(() => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const confirmed = typed === code;

  async function remove() {
    if (deleting || !confirmed) return;
    setDeleting(true);
    setError("");
    const failure = await requestReportDeletion(slug);
    if (failure) {
      setError(failure);
      setDeleting(false);
      return;
    }
    onDeleted?.();
    onClose();
    router.refresh();
  }

  return (
    <Modal alert open title="删除汇报" busy={deleting} onClose={onClose}>
      <p className="type-body text-[var(--text-body)]">{children}</p>
      <p className="mt-4 type-caption text-[var(--text-secondary)]">
        请输入验证码{" "}
        <span className="inline-flex items-center font-medium tabular-nums text-[var(--text-primary)]">
          {code}
          <CopyIconButton
            text={code}
            label="复制验证码"
            copiedLabel="验证码已复制"
            onCopyError={() => setError("复制失败，请稍后重试")}
          />
        </span>{" "}
        确认删除：
      </p>
      <OtpCodeInput
        value={typed}
        readOnly={deleting}
        onValueChange={(value) => {
          setTyped(value);
          setError("");
        }}
        placeholder="输入上方 6 位验证码"
        autoComplete="off"
        aria-label="删除汇报验证码"
        aria-invalid={Boolean(error)}
        className={`input input-row mt-2 tabular-nums tracking-[0.2em] placeholder:tracking-normal ${error ? "input-error" : ""}`}
      />
      {/* 错误行固定占位，避免出现时布局跳动 */}
      <p role="alert" className="mt-2 field-message">
        {error}
      </p>
      <div className="modal-actions">
        <button
          type="button"
          onClick={onClose}
          disabled={deleting}
          className="btn-secondary"
        >
          取消
        </button>
        <button
          type="button"
          onClick={remove}
          disabled={!confirmed || deleting}
          className="btn-danger"
        >
          <StableButtonLabel
            active={deleting ? "删除中…" : "删除"}
            states={["删除", "删除中…"]}
          />
        </button>
      </div>
    </Modal>
  );
}
