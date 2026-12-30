"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CopyPillButton } from "@/shared/ui/copy-feedback-button";
import { ShareLinkMenu } from "./share-link-menu";
import { ShareSettingsModal } from "@/features/sharing/share-settings-modal";
import { shareClipboardText } from "@/features/sharing/share-copy";

// 分享管理页行操作：设置（有效期/提取码/暂停 + 更换链接）、复制、撤销；失败统一通过顶部通知提示，避免遮挡相邻条目。
export function ShareRowActions({
  shareId,
  token,
  passcode,
  active,
  disabled,
  expiresAt,
}: {
  shareId: string;
  token: string;
  passcode: string | null;
  active: boolean;
  disabled: boolean;
  expiresAt: string | null;
}) {
  const router = useRouter();
  const [revoking, setRevoking] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 更换链接后的新 token 先本地生效；服务端刷新后 props.token 变成新值，覆盖自动失效
  const [rotated, setRotated] = useState<{
    previous: string;
    token: string;
  } | null>(null);
  const currentToken = rotated?.previous === token ? rotated.token : token;

  async function revoke() {
    if (revoking) return;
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
      router.refresh();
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
            `${location.origin}/share/${currentToken}`,
            passcode,
          )
        }
        label="复制链接"
        disabled={!active || disabled || revoking}
        onCopyError={() => toast.error("复制失败，请重试")}
        className="btn-pill-sm"
      />
      <ShareLinkMenu
        busy={revoking}
        previewHref={
          active && !disabled ? `/share/${currentToken}?preview=1` : undefined
        }
        onSettings={() => setSettingsOpen(true)}
        onRevoke={() => void revoke()}
      />

      {settingsOpen && (
        <ShareSettingsModal
          open
          share={{ id: shareId, expiresAt, passcode, disabled }}
          onClose={() => setSettingsOpen(false)}
          onTokenRotated={(next) => {
            setRotated({ previous: token, token: next });
            router.refresh();
          }}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  );
}
