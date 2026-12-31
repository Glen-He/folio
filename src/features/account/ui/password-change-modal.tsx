"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import {
  IconCheck,
  IconChevronLeft,
  IconEye,
  IconEyeOff,
} from "@/shared/ui/icons";
import { showGuestOtpFromResponse } from "@/features/auth/guest/guest-otp-store";
import {
  PASSWORD_RULE_TEXT,
  passwordPolicyError,
} from "@/features/auth/password-policy";
import {
  applyOtpRetry,
  useOtpCooldown,
} from "@/features/auth/use-otp-cooldown";
import { OtpSendField } from "@/features/auth/otp-send-field";
import { isOtpCode } from "@/features/auth/otp-code";

// 状态机：验证（密码 / 邮箱验证码）→ 设置新密码 → 完成
type Mode = "password" | "otp" | "new-password" | "success";

// 轻量强度评估：弱 / 一般 / 强
function passwordStrength(pw: string): 0 | 1 | 2 | 3 {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 2) return 1;
  if (score <= 3) return 2;
  return 3;
}

const STRENGTH_META = {
  1: { label: "弱", color: "var(--danger-text)" },
  2: { label: "一般", color: "var(--warning-text)" },
  3: { label: "强", color: "var(--success-text)" },
} as const;

function EyeToggle({
  shown,
  onToggle,
}: {
  shown: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "隐藏密码" : "显示密码"}
      className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-[var(--radius-inline)] text-[var(--icon-muted)] transition-colors hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)]"
    >
      {shown ? (
        <IconEyeOff className="h-[19px] w-[19px]" />
      ) : (
        <IconEye className="h-[19px] w-[19px]" />
      )}
    </button>
  );
}

function BackLink({
  onClick,
  label = "返回验证",
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-action self-start mb-4"
    >
      <IconChevronLeft className="h-4 w-4" />
      {label}
    </button>
  );
}

export function PasswordChangeModal({
  open,
  onClose,
  currentEmail,
}: {
  open: boolean;
  onClose: () => void;
  currentEmail: string;
}) {
  if (!open) return null;
  return <PasswordChangeDialog onClose={onClose} currentEmail={currentEmail} />;
}

function PasswordChangeDialog({
  onClose,
  currentEmail,
}: {
  onClose: () => void;
  currentEmail: string;
}) {
  const [mode, setMode] = useState<Mode>("password");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [cooldown, setCooldown] = useOtpCooldown();
  // 每日上限（自然日 10 次）：按钮静态禁用显示"明日再试"，不跑秒级倒计时
  const [dailyLimit, setDailyLimit] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newShow, setNewShow] = useState(false);
  const [confirmShow, setConfirmShow] = useState(false);
  const [newPasswordError, setNewPasswordError] = useState("");

  const [passwordChangeToken, setPasswordChangeToken] = useState("");
  const closeTimer = useRef<number | null>(null);
  const otpRef = useRef<HTMLInputElement | null>(null);
  const otpVerificationPendingRef = useRef(false);

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  // ── 发送邮箱验证码 ──
  async function sendOtp() {
    if (otpSending) return;
    setMsg(null);
    setOtpSending(true);
    try {
      const res = await fetch("/api/account/password/send-otp", {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ ok: false, text: data.error ?? "发送失败" });
        applyOtpRetry(data, setDailyLimit, setCooldown);
        return;
      }
      applyOtpRetry(data, setDailyLimit, setCooldown, 60);
      setOtpSent(true);
      // 游客模式：响应体直接携带验证码，立即显示（事件驱动，无轮询）
      showGuestOtpFromResponse(data);
      otpRef.current?.focus({ preventScroll: true });
    } catch {
      setMsg({ ok: false, text: "网络异常，请重试" });
    } finally {
      setOtpSending(false);
    }
  }

  function onVerified(token: string) {
    setShowPassword(false);
    setCurrentPassword("");
    setOtp("");
    setPasswordChangeToken(token);
    setMsg(null);
    setMode("new-password");
  }

  // ── 方式一：当前密码验证 ──
  async function verifyByPassword() {
    if (loading) return;
    setPasswordError("");
    setMsg(null);
    if (!currentPassword) {
      setPasswordError("请输入当前密码");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/account/password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: "password", password: currentPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordError(data.error ?? "当前密码错误");
        return;
      }
      onVerified(data.passwordChangeToken);
    } catch {
      setPasswordError("网络异常，请重试");
    } finally {
      setLoading(false);
    }
  }

  // ── 方式二：邮箱验证码（输满 6 位自动验证）──
  async function verifyByOtp(otpValue: string) {
    if (!isOtpCode(otpValue) || otpVerificationPendingRef.current) return;
    otpVerificationPendingRef.current = true;
    setLoading(true);
    setMsg(null);
    try {
      const res = await fetch("/api/account/password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: "otp", otp: otpValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtp("");
        setMsg({ ok: false, text: data.error ?? "验证失败" });
        return;
      }
      onVerified(data.passwordChangeToken);
    } catch {
      setOtp("");
      setMsg({ ok: false, text: "网络异常，请重试" });
    } finally {
      otpVerificationPendingRef.current = false;
      setLoading(false);
    }
  }

  // ── 提交新密码 ──
  async function submitNewPassword() {
    if (loading) return;
    setNewPasswordError("");
    setMsg(null);
    const pwdError = passwordPolicyError(newPassword);
    if (pwdError) {
      setNewPasswordError(pwdError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setNewPasswordError("两次输入的密码不一致");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/account/password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passwordChangeToken, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNewPasswordError(data.error ?? "修改失败");
        return;
      }
      setMode("success");
      closeTimer.current = window.setTimeout(() => {
        onClose();
        window.location.reload();
      }, 1600);
    } catch {
      setNewPasswordError("网络异常，请重试");
    } finally {
      setLoading(false);
    }
  }

  const strength = passwordStrength(newPassword);
  const strengthMeta = strength === 0 ? null : STRENGTH_META[strength];
  const busy = loading || otpSending;
  const dirty =
    mode !== "success" && (newPassword !== "" || confirmPassword !== "");

  return (
    <Modal
      open
      onClose={onClose}
      title="修改密码"
      busy={busy}
      dirty={dirty}
      lockHeight
      bodyClassName="security-modal-body-step"
    >
      {(mode === "password" || mode === "otp") && (
        <SegmentedControl
          value={mode}
          ariaLabel="验证方式"
          disabled={busy}
          className="mb-5"
          onChange={(method) => {
            if (method === mode) return;
            setShowPassword(false);
            setMsg(null);
            setMode(method);
          }}
          options={[
            { value: "password", label: "当前密码" },
            { value: "otp", label: "邮箱验证码" },
          ]}
        />
      )}
      {mode === "password" && (
        <form
          key="password"
          className="animate-step"
          onSubmit={(event) => {
            event.preventDefault();
            void verifyByPassword();
          }}
        >
          <div>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="输入当前密码"
                aria-label="当前密码"
                value={currentPassword}
                readOnly={busy}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPasswordError("");
                }}
                autoComplete="current-password"
                className={`input input-with-trailing ${passwordError ? "input-error" : ""}`}
              />
              <EyeToggle
                shown={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
              />
            </div>
            <p className="field-error">{passwordError}</p>
            <div className="mt-4 flex justify-between items-center gap-3">
              <Link href="/forgot" className="btn-action">
                忘记密码？
              </Link>
              <button
                type="submit"
                disabled={busy || !currentPassword}
                className="btn-primary"
              >
                <StableButtonLabel
                  active={loading ? "验证中…" : "验证身份"}
                  states={["验证身份", "验证中…"]}
                />
              </button>
            </div>
          </div>
        </form>
      )}
      {mode === "otp" && (
        <div key="otp" className="animate-step">
          <div>
            <p className="type-body text-[var(--text-secondary)]">
              验证码将发送至{" "}
              <span className="break-email font-medium text-[var(--text-primary)]">
                {currentEmail}
              </span>
            </p>

            {/* 单框内嵌发送：输入满 6 位自动验证 */}
            <OtpSendField
              ref={otpRef}
              value={otp}
              onValueChange={(value) => {
                setOtp(value);
                setMsg(null);
              }}
              onComplete={(value) => void verifyByOtp(value)}
              onSend={() => void sendOtp()}
              sending={otpSending}
              cooldown={cooldown}
              dailyLimit={dailyLimit}
              sent={otpSent}
              disabled={loading}
              invalid={Boolean(msg && !msg.ok)}
              ariaLabel="验证码"
              className="mt-4"
            />
            <p className="mt-2 type-caption text-[var(--text-secondary)]">
              输入 6 位验证码后自动验证，5 分钟内有效
            </p>
            <p
              role="status"
              className={`field-error ${loading ? "text-[var(--text-secondary)]" : ""}`}
            >
              {loading ? "验证中…" : msg?.text}
            </p>
          </div>
        </div>
      )}

      {mode === "new-password" && (
        <div key="new-password" className="animate-step security-step">
          <BackLink
            onClick={() => {
              setMode("password");
              setPasswordChangeToken("");
            }}
          />

          <label htmlFor="account-new-password" className="mb-2 type-label">
            设置新密码
          </label>
          <div className="relative">
            <input
              id="account-new-password"
              type={newShow ? "text" : "password"}
              placeholder={PASSWORD_RULE_TEXT}
              value={newPassword}
              readOnly={busy}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setNewPasswordError("");
              }}
              autoComplete="new-password"
              className={`input input-with-trailing ${newPasswordError ? "input-error" : ""}`}
            />
            <EyeToggle shown={newShow} onToggle={() => setNewShow((v) => !v)} />
          </div>
          <div
            className={`pw-strength ${strengthMeta ? "" : "pw-strength-hidden"}`}
            aria-hidden={!strengthMeta}
          >
            <span className="pw-bars">
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className="pw-bar"
                  style={
                    strengthMeta && i <= strength
                      ? { background: strengthMeta.color }
                      : undefined
                  }
                />
              ))}
            </span>
            <span className="pw-strength-label">
              密码强度：{strengthMeta?.label ?? "弱"}
            </span>
          </div>

          <label
            htmlFor="account-confirm-password"
            className="mb-2 mt-4 block type-label"
          >
            确认新密码
          </label>
          <div className="relative">
            <input
              id="account-confirm-password"
              type={confirmShow ? "text" : "password"}
              placeholder="请再次输入新密码"
              value={confirmPassword}
              readOnly={busy}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setNewPasswordError("");
              }}
              autoComplete="new-password"
              className={`input input-with-trailing ${newPasswordError ? "input-error" : ""}`}
            />
            <EyeToggle
              shown={confirmShow}
              onToggle={() => setConfirmShow((v) => !v)}
            />
          </div>
          <p className="field-error">{newPasswordError}</p>

          <div className="modal-actions security-step-actions">
            <button
              type="button"
              onClick={submitNewPassword}
              disabled={loading || !newPassword || !confirmPassword}
              className="btn-primary"
            >
              <StableButtonLabel
                active={loading ? "保存中…" : "更新密码"}
                states={["更新密码", "保存中…"]}
              />
            </button>
          </div>
        </div>
      )}

      {mode === "success" && (
        <div
          key="success"
          className="animate-step security-step security-step-success"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
            <IconCheck className="h-7 w-7" />
          </div>
          <p className="mt-3 type-subtitle text-[var(--text-primary)]">
            密码已更新
          </p>
          <p className="mt-1.5 max-w-[280px] type-body text-[var(--text-secondary)]">
            为保障账号安全，其他设备的登录状态已失效。
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              window.location.reload();
            }}
            className="btn-primary mt-5"
          >
            完成
          </button>
        </div>
      )}
    </Modal>
  );
}
