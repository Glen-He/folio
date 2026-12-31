"use client";

import { useCallback, useRef, useState } from "react";
import { APP_FULL_NAME } from "@/shared/brand";
import { useAutoSharePasscode } from "@/features/sharing/use-auto-share-passcode";
import { IconLock } from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";

const TARGETS = {
  report: {
    endpoint: "share",
    action: "查看汇报",
  },
  board: {
    endpoint: "share-board",
    action: "进入分享面板",
  },
} as const;

type SharePasswordTarget = keyof typeof TARGETS;

// 分享密码门：验证通过后刷新当前页面，让服务端读取新签发的解锁 Cookie。
export function SharePasswordGate({
  token,
  title,
  target,
}: {
  token: string;
  title: string;
  target: SharePasswordTarget;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);
  const config = TARGETS[target];

  const submit = useCallback(async (providedPassword?: string) => {
    const nextPassword = providedPassword ?? password;
    if (nextPassword.length !== 4 || inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError("");
    let navigating = false;
    try {
      const res = await fetch(`/api/${config.endpoint}/${token}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: nextPassword }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "提取码不正确");
        return;
      }
      window.location.replace(`${window.location.pathname}${window.location.search}`);
      navigating = true;
    } catch {
      setError("网络异常，请重试");
    } finally {
      if (!navigating) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [config.endpoint, password, token]);

  useAutoSharePasscode(true, (passcode) => {
    setPassword(passcode);
    void submit(passcode);
  });

  return (
    <main className="flex min-h-svh items-center justify-center bg-[var(--page-bg)] px-6 py-12">
      <div className="status-card">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
          <IconLock className="h-6 w-6" />
        </div>
        <h1 className="text-center type-section-title text-[var(--text-primary)]">
          {title}
        </h1>
        <p className="mt-1.5 text-center type-caption text-[var(--text-secondary)]">
          请输入分享者提供的 4 位提取码
        </p>
        <input
          type="text"
          aria-label="提取码"
          aria-invalid={Boolean(error)}
          value={password}
          readOnly={loading}
          onChange={(e) => {
            setPassword(
              e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 4),
            );
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.repeat) void submit();
          }}
          placeholder="4 位提取码"
          maxLength={4}
          autoCapitalize="characters"
          {...NO_AUTOFILL_INPUT_PROPS}
          className={`input mt-5 text-center tabular-nums tracking-[0.24em] placeholder:tracking-normal ${error ? "input-error" : ""}`}
        />
        {/* 错误行固定占位：避免密码错误提示出现时卡片高度跳变 */}
        <p role="alert" className="mt-2 text-center field-message">{error}</p>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={loading || password.length !== 4}
          className="btn-primary mt-4 w-full"
        >
          {loading ? "验证中…" : config.action}
        </button>
        <p className="mt-5 text-center type-caption text-[var(--text-secondary)]">
          来自 {APP_FULL_NAME} 的分享
        </p>
      </div>
    </main>
  );
}
