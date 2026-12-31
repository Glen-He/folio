"use client";

import { GUEST_EMAIL_DOMAIN } from "@/features/auth/guest/guest-domain";
import { useRef, useState } from "react";
import Link from "next/link";
import { requestReset, submitReset } from "./password-recovery-client";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { PASSWORD_RULE_TEXT, passwordPolicyError } from "./password-policy";
import { IconEye, IconEyeOff, IconLock, IconMail } from "@/shared/ui/icons";

export function ForgotPasswordForm() {
  const field = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    setError("");

    const normalized = email.trim();
    if (!normalized || field.current?.validity.typeMismatch) {
      setError(normalized ? "请输入有效的邮箱地址" : "请输入邮箱");
      field.current?.focus();
      return;
    }

    setLoading(true);
    const failure = await requestReset(normalized);
    setLoading(false);
    if (failure) {
      setError(failure);
      field.current?.focus();
      return;
    }
    setEmail(normalized);
    setSent(true);
  }

  if (sent) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-[var(--page-bg)] px-6 py-12 text-[var(--text-primary)] antialiased">
        <div className="status-card text-center">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <IconMail className="h-6 w-6" />
          </div>
          <h1 className="type-section-title tracking-[-0.01em] text-[var(--text-primary)]">
            请查收邮件
          </h1>
          {email.toLowerCase().endsWith("@" + GUEST_EMAIL_DOMAIN) ? (
            <p className="mt-2 type-body text-[var(--text-secondary)]">
              当前为 <span className="font-medium text-[var(--text-primary)]">游客模式</span>，无需接收邮件；
              <br />
              页面顶部将 <span className="font-medium text-[var(--accent-text)]">弹窗</span> 显示「游客验证码」。
            </p>
          ) : (
            <p className="mt-2 type-body text-[var(--text-secondary)]">
              若 <span className="break-email font-medium text-[var(--text-primary)]">{email}</span>{" "}
              已注册，将发送重置密码邮件（1 小时内有效）。
              <br />
              如未收到，请查看垃圾邮件箱。
            </p>
          )}
          <Link
            href="/"
            className="btn-primary mt-7 w-full"
          >
            返回登录
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-[var(--page-bg)] px-6 py-12 text-[var(--text-primary)] antialiased">
      <div className="status-card">
        <h1 className="text-center type-section-title tracking-[-0.01em] text-[var(--text-primary)]">
          忘记密码
        </h1>

        <form onSubmit={handleSubmit} noValidate className="mt-6">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--icon-muted)]">
              <IconMail className="h-[19px] w-[19px]" />
            </span>
            <input
              ref={field}
              type="email"
              readOnly={loading}
              aria-describedby="forgot-error"
              aria-label="邮箱"
              placeholder="邮箱"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError("");
              }}
              autoComplete="email"
              aria-invalid={Boolean(error)}
              className={`input input-with-leading ${error ? "input-error" : ""}`}
            />
          </div>

          <p id="forgot-error" role="alert" className="mt-2 field-message">
            {error}
          </p>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary mt-3 w-full"
          >
            {loading ? "发送中…" : "发送重置链接"}
          </button>
        </form>

        <p className="mt-6 text-center type-body">
          <Link href="/" className="btn-action">
            返回登录
          </Link>
        </p>
      </div>
    </main>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const first = useRef<HTMLInputElement>(null);
  const second = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [invalidField, setInvalidField] = useState<"password" | "confirm" | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    setError("");

    const pwdError = passwordPolicyError(password);
    if (pwdError || password !== confirm) {
      setError(pwdError || "两次输入的密码不一致");
      setInvalidField(pwdError ? "password" : "confirm");
      (pwdError ? first : second).current?.focus();
      return;
    }
    setInvalidField(null);
    setLoading(true);
    const failure = await submitReset(token, password);
    if (failure) {
      setError(failure);
      setLoading(false);
      return;
    }
    toast.success("密码已重置，请重新登录");
    router.replace("/");
  }

  if (!token) {
    return (
      <main className="flex min-h-svh items-center justify-center px-6 py-12">
        <div className="status-card text-center">
          <h1 className="type-section-title">链接无效或已过期</h1>
          <Link href="/forgot" className="btn-primary mt-6">重新申请重置密码</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-[var(--page-bg)] px-6 py-12 text-[var(--text-primary)] antialiased">
      <div className="status-card">
        <h1 className="text-center type-section-title tracking-[-0.01em] text-[var(--text-primary)]">
          设置新密码
        </h1>
        <p className="mt-2 text-center type-caption text-[var(--text-secondary)]">
          {PASSWORD_RULE_TEXT}
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-7 flex flex-col gap-4">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--icon-muted)]">
              <IconLock className="h-[19px] w-[19px]" />
            </span>
            <input
              type={showPassword ? "text" : "password"}
              aria-label="新密码"
              placeholder="新密码"
              ref={first}
              value={password}
              readOnly={loading}
              aria-describedby="reset-error"
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
              autoComplete="new-password"
              aria-invalid={Boolean(error) && invalidField === "password"}
              className={`input input-with-leading input-with-trailing ${error && invalidField === "password" ? "input-error" : ""}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-[var(--radius-inline)] text-[var(--icon-muted)] transition-colors hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)]"
            >
              {showPassword ? (
                <IconEyeOff className="h-[19px] w-[19px]" />
              ) : (
                <IconEye className="h-[19px] w-[19px]" />
              )}
            </button>
          </div>

          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--icon-muted)]">
              <IconLock className="h-[19px] w-[19px]" />
            </span>
            <input
              type={showPassword ? "text" : "password"}
              aria-label="确认新密码"
              placeholder="确认新密码"
              ref={second}
              value={confirm}
              readOnly={loading}
              aria-describedby="reset-error"
              onChange={(e) => {
                setConfirm(e.target.value);
                setError("");
              }}
              autoComplete="new-password"
              aria-invalid={Boolean(error) && invalidField === "confirm"}
              className={`input input-with-leading ${error && invalidField === "confirm" ? "input-error" : ""}`}
            />
          </div>

          <p id="reset-error" role="alert" className="-mt-1 text-center field-message">
            {error}
          </p>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? "提交中…" : "重置密码"}
          </button>
        </form>

        <p className="mt-6 text-center type-body">
          <Link href="/" className="btn-action">
            返回登录
          </Link>
        </p>
      </div>
    </main>
  );
}
