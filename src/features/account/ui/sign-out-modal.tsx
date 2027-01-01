"use client";

import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";

export function SignOutModal({
  open,
  onClose,
  onConfirm,
  isGuest = false,
  loading,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  isGuest?: boolean;
  loading?: boolean;
  error?: string;
}) {
  return (
    <Modal
      alert
      open={open}
      onClose={onClose}
      title={isGuest ? "退出游客体验？" : "退出当前设备？"}
      busy={loading}
    >
      <p className="type-body text-[var(--text-secondary)]">
        {isGuest
          ? "退出后，当前游客账号及沙箱内的全部汇报和分享将立即清除，无法恢复。"
          : "退出后，当前设备需重新登录才能继续使用该账号。"}
      </p>
      <p role="alert" className="mt-2 field-message">
        {error}
      </p>
      <div className="modal-actions">
        <button type="button" onClick={onClose} disabled={loading} className="btn-secondary">
          取消
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={loading}
          className="btn-danger"
        >
          <StableButtonLabel
            active={loading ? "退出中…" : "确认退出"}
            states={["确认退出", "退出中…"]}
          />
        </button>
      </div>
    </Modal>
  );
}
