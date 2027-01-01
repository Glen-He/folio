"use client";
import { submitJson } from "@/shared/json-mutation";

import { useCallback, useEffect, useRef, useState } from "react";
import { useClientSnapshot } from "@/shared/use-client-snapshot";
import { APP_FULL_NAME } from "@/shared/brand";
import { sharePasscodeFromHash } from "./share-copy";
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
  const passcode = useClientSnapshot(() => sharePasscodeFromHash(window.location.hash));
  const [phase, setPhase] = useState<"initial" | "input" | "submitting">("initial");
  // undefined 表示客户端还未接管，null 表示已确认需要手动输入。
  const checking = phase === "initial" && passcode !== null;
  const loading = phase === "submitting";
  const inFlight = useRef(false);
  const config = TARGETS[target];

  const submit = useCallback(async (nextPassword: string) => {
    if (nextPassword.length !== 4 || inFlight.current) return;
    inFlight.current = true;
    if (!checking) setPhase("submitting");
    setError("");
    let navigating = false;
    try {
      const result = await submitJson("/api/" + config.endpoint + "/" + token + "/unlock", "POST", {
        password: nextPassword,
      });
      if (!result.ok) {
        setError(result.error ?? "验证失败，请重试");
        return;
      }
      window.location.replace(`${window.location.pathname}${window.location.search}`);
      navigating = true;
    } catch {
      setError("网络异常，请重试");
    } finally {
      if (!navigating) {
        inFlight.current = false;
        setPhase("input");
      }
    }
  }, [checking, config.endpoint, token]);

  // 链接中的提取码只交给验证请求，发出前即移除片段，不回填到手动输入框。
  useEffect(() => {
    if (!checking || !passcode || inFlight.current) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    void submit(passcode);
  }, [checking, passcode, submit]);

  return (
    <main className="flex min-h-svh items-center justify-center bg-[var(--page-bg)] px-6 py-12">
      <div className="status-card">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
          <IconLock className="h-6 w-6" />
        </div>
        <h1 className="text-center type-section-title text-[var(--text-primary)]">
          {title}
        </h1>
        <div className="relative">
          {checking && (
            <p role="status" className="absolute inset-0 grid place-items-center type-body text-[var(--text-secondary)]">
              <span className="[@media(scripting:none)]:hidden">正在验证分享链接…</span>
              <noscript>请启用 JavaScript 后验证分享链接</noscript>
            </p>
          )}
          <div inert={checking} className={checking ? "invisible" : undefined}>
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
                if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.repeat) void submit(password);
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
              onClick={() => void submit(password)}
              disabled={loading || password.length !== 4}
              className="btn-primary mt-4 w-full"
            >
              {loading ? "验证中…" : config.action}
            </button>
          </div>
        </div>
        <p className="mt-5 text-center type-caption text-[var(--text-secondary)]">
          来自 {APP_FULL_NAME} 的分享
        </p>
      </div>
    </main>
  );
}
