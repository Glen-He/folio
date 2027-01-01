"use client";

import { isOtpCode } from "@/shared/otp-code";

const listeners = new Set<() => void>();
let current: string | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

export function subscribeGuestOtp(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getGuestOtp() {
  return current;
}

function publish(code: string | null) {
  current = code;
  listeners.forEach((listener) => listener());
}

/** 只展示发码接口返回的游客验证码，重复发码从最新一次重新计时。 */
export function showGuestOtpFromResponse(data: unknown) {
  const code = (data as { guestOtp?: { code?: unknown } } | null)?.guestOtp?.code;
  if (!isOtpCode(code)) return;
  clearTimeout(hideTimer);
  publish(code);
  hideTimer = setTimeout(() => publish(null), 5_000);
}
