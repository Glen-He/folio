"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CopyIconButton } from "@/shared/ui/copy-feedback-button";
import { IconLock } from "@/shared/ui/icons";
import { TopNotice } from "@/features/auth/top-notice";
import {
  subscribeGuestOtp,
  getGuestOtp,
} from "@/features/auth/guest/guest-otp-store";

/** 退场期间仅保留上一帧内容，下一次通知会取消旧的卸载操作。 */
export function GuestOtpModal() {
  const current = useSyncExternalStore(subscribeGuestOtp, getGuestOtp, () => null);
  const [displayed, setDisplayed] = useState(current);
  const host = useRef<HTMLDivElement>(null);
  if (current && current !== displayed) setDisplayed(current);

  useEffect(() => {
    if (current || !host.current) return;
    let cancelled = false;
    const animations = host.current.getAnimations();
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (!cancelled && !getGuestOtp()) setDisplayed(null);
    });
    return () => { cancelled = true; };
  }, [current]);

  const code = current ?? displayed;
  if (!code) return null;
  return (
    <TopNotice
      ref={host}
      mounted={!!current}
      interactive
      className="top-notice-card-otp"
    >
      <div className="flex h-full items-center" style={{ gap: 10 }}>
          {/* 左：20px 蓝色线框锁 */}
          <IconLock className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />

          {/* 单一行：标题 + 数字 + 复制按钮，全部同一水平线 */}
          <span
            className="type-label"
            style={{
              color: "var(--text-primary)",
              letterSpacing: "-0.01em",
              whiteSpace: "nowrap",
            }}
          >
            游客验证码
          </span>
          <span
            aria-label={`验证码 ${code}`}
            className="type-section-title"
            style={{
              letterSpacing: "0.12em",
              color: "var(--accent-text)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {code}
          </span>
          <CopyIconButton
            text={code}
            label="复制验证码"
            copiedLabel="验证码已复制"
            inline
          />
      </div>
    </TopNotice>
  );
}
