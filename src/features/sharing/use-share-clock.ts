"use client";

import { useEffect, useState } from "react";

// 只等待最近的到期点。长有效期分段计时，后台标签恢复时重新核对实际时间。
export function useShareClock(deadlines: (string | null)[], initialNow?: number) {
  const [now, setNow] = useState(initialNow ?? Date.now);
  let next = Infinity;
  for (const value of deadlines) {
    if (!value) continue;
    const time = Date.parse(value);
    if (time > now && time < next) next = time;
  }
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      const current = Date.now();
      if (current >= next) setNow(current);
      else timer = window.setTimeout(schedule, Math.min(next - current, 2_147_483_647));
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("pageshow", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("pageshow", schedule);
    };
  }, [next]);
  return now;
}
