"use client";

import { useState } from "react";
import { ActionMenu } from "@/shared/ui/action-menu";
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
    <Modal open onClose={onCancel} title={rotate ? "更换链接？" : "撤销链接？"}>
      <p className="type-body text-[var(--text-body)]">
        {rotate
          ? "旧链接将立即失效，分享设置保持不变。"
          : "持有此链接的人将无法继续访问，撤销后无法恢复。"}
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
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [action, setAction] = useState<Change | null>(null);
  function choose(next: Change | "settings") {
    setAnchor(null);
    anchor?.focus({ preventScroll: true });
    if (next === "settings") onSettings?.();
    else setAction(next);
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-label="更多链接操作"
        aria-expanded={!!anchor}
        disabled={busy}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="grid size-[var(--control-height-compact)] shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition-colors enabled:hover:bg-[var(--control-hover)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)]"
      >
        <IconMoreHorizontal className="size-4" />
      </button>
      {anchor && (
        <ActionMenu
          anchor={anchor}
          label="链接操作"
          close={() => setAnchor(null)}
        >
          {previewHref ? (
            <a
              href={previewHref}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              className="action-menu-item"
              onClick={() => setAnchor(null)}
            >
              <IconExternalLink />
              访客预览
            </a>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled
              className="action-menu-item"
            >
              <IconExternalLink />
              访客预览
            </button>
          )}
          {onSettings ? (
            <button
              type="button"
              role="menuitem"
              className="action-menu-item"
              onClick={() => choose("settings")}
            >
              <IconSliders />
              分享设置
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="action-menu-item"
              disabled={!onRotate}
              onClick={() => choose("rotate")}
            >
              <IconLink />
              更换链接
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            data-tone="danger"
            className="action-menu-item"
            onClick={() => choose("revoke")}
          >
            <IconTrash />
            撤销链接
          </button>
        </ActionMenu>
      )}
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
