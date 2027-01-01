"use client";

import { useState } from "react";
import { ActionItem, ActionLink, ActionMenu } from "@/shared/ui/action-menu";
import {
  IconExternalLink,
  IconLink,
  IconMoreHorizontal,
  IconSliders,
  IconTrash,
} from "@/shared/ui/icons";
import { Modal } from "@/shared/ui/modal/modal";

type Change = "rotate" | "revoke";

export function LinkConfirmation({
  action,
  onConfirm,
  onCancel,
}: {
  action: Change;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const rotate = action === "rotate";
  return (
    <Modal
      alert
      open
      onClose={onCancel}
      title={rotate ? "更换链接？" : "撤销链接？"}
    >
      <p className="type-body text-[var(--text-body)]">
        {rotate
          ? "旧链接将立即失效，分享设置保持不变。"
          : "撤销后链接立即失效，无法继续访问，且不可恢复。"}
      </p>
      <div className="modal-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          取消
        </button>
        <button type="button" className="btn-danger" onClick={onConfirm}>
          {rotate ? "确认更换" : "确认撤销"}
        </button>
      </div>
    </Modal>
  );
}

export function ShareLinkMenu({
  busy,
  previewHref,
  onRevoke,
  onRotate,
  onSettings,
}: {
  busy: boolean;
  previewHref?: string;
  onRevoke: () => void;
  onRotate?: () => void;
  onSettings?: () => void;
}) {
  const [action, setAction] = useState<Change | null>(null);
  return (
    <>
      <ActionMenu
        label="链接操作"
        disabled={busy}
        trigger={
          <button
            type="button"
            aria-label="更多链接操作"
            className="grid size-[var(--control-height-compact)] shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition-colors enabled:hover:bg-[var(--control-hover)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)]"
          >
            <IconMoreHorizontal className="size-4" />
          </button>
        }
      >
        {previewHref ? (
          <ActionLink
            href={previewHref}
            target="_blank"
            rel="noopener noreferrer"
            className="action-menu-item"
          >
            <IconExternalLink />
            访客预览
          </ActionLink>
        ) : (
          <ActionItem disabled className="action-menu-item">
            <IconExternalLink />
            访客预览
          </ActionItem>
        )}
        {onSettings ? (
          <ActionItem className="action-menu-item" onClick={onSettings}>
            <IconSliders />
            分享设置
          </ActionItem>
        ) : (
          <ActionItem
            className="action-menu-item"
            disabled={!onRotate}
            onClick={() => setAction("rotate")}
          >
            <IconLink />
            更换链接
          </ActionItem>
        )}
        <ActionItem
          data-tone="danger"
          className="action-menu-item"
          onClick={() => setAction("revoke")}
        >
          <IconTrash />
          撤销链接
        </ActionItem>
      </ActionMenu>
      {action && (
        <LinkConfirmation
          action={action}
          onCancel={() => setAction(null)}
          onConfirm={() => {
            setAction(null);
            if (action === "rotate") onRotate?.();
            else onRevoke();
          }}
        />
      )}
    </>
  );
}
