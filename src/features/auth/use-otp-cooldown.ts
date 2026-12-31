"use client";

import { useCallback, useEffect, useState } from "react";

/** 以截止时间计算剩余秒数，标签页回到前台时立即校准。 */
export function useOtpCooldown() {
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const start = useCallback((duration: number) => {
    const delay = Number.isFinite(duration) ? Math.max(0, duration) : 0;
    setDeadline(delay ? Date.now() + delay * 1000 : 0);
    setSeconds(Math.ceil(delay));
  }, []);

  useEffect(() => {
    if (!deadline) return;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const remaining = Math.max(0, deadline - Date.now());
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining) timer = window.setTimeout(refresh, remaining % 1000 || 1000);
      else setDeadline(0);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [deadline]);
  return [seconds, start] as const;
}

export function applyOtpRetry(
  data: { code?: unknown; retryAfter?: unknown } | null | undefined,
  setDailyLimit: (value: boolean) => void,
  setCooldown: (value: number) => void,
  fallbackSeconds?: number,
): void {
  if (
    data?.code === "OTP_DAILY_LIMIT" ||
    (typeof data?.retryAfter === "number" && data.retryAfter > 600)
  ) {
    setDailyLimit(true);
    return;
  }
  if (typeof data?.retryAfter === "number" && data.retryAfter > 0) {
    setCooldown(data.retryAfter);
  } else if (fallbackSeconds) {
    setCooldown(fallbackSeconds);
  }
}
