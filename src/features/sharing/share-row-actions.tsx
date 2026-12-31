"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CopyPillButton } from "@/shared/ui/copy-feedback-button";
import { ShareLinkMenu } from "./share-link-menu";
import { shareClipboardText } from "@/features/sharing/share-copy";

// 分享管理页行操作：设置（有效期/提取码/暂停 + 更换链接）、复制、撤销；失败统一通过顶部通知提示，避免遮挡相邻条目。
export function ShareRowActions({
  shareId,
  token,
  passcode,
  active,
  refreshing,
  onSettings,
  onRevoked,
}: {
  shareId: string;
  token: string;
  passcode: string | null;
  active: boolean;
  refreshing: boolean;
  onSettings: () => void;
  onRevoked: () => void;
}) {
  const [revoking, setRevoking] = useState(false);
  const busy = refreshing || revoking;

  async function revoke() {
    if (busy) return;
    setRevoking(true);
    try {
      const response = await fetch(`/api/shares/${shareId}`, {
        method: "DELETE",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(data?.error ?? "操作失败，请重试");
        return;
      }
      onRevoked();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="relative flex shrink-0 justify-end items-center gap-2 max-sm:col-span-2">
      <CopyPillButton
        text={() =>
          shareClipboardText(
            `${location.origin}/share/${token}`,
            passcode,
          )
        }
        label="复制链接"
        disabled={!active || busy}
        onCopyError={() => toast.error("复制失败，请重试")}
        className="btn-pill-sm"
      />
      <ShareLinkMenu
        busy={busy}
        previewHref={
          active && !busy ? `/share/${token}?preview=1` : undefined
        }
        onSettings={onSettings}
        onRevoke={() => void revoke()}
      />
    </div>
  );
}
