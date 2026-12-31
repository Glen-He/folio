import { useEffect, useMemo, useState } from "react";
import type { ReviewDetailView, ReviewItemView } from "../review-types";

// 只记录对方最近一次发言的时间，查看与处理状态相互独立。
export function incomingAt(item: ReviewItemView, owner: boolean) {
  const me = owner ? "owner" : "reviewer";
  return item.replies.reduce(
    (last, r) =>
      r.authorRole === me ? last : Math.max(last, Date.parse(r.updatedAt)),
    item.createdByRole === me ? 0 : Date.parse(item.updatedAt),
  );
}
function stored(key: string): Record<string, number> {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "{}");
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}
export function useReviewUnread(
  review: ReviewDetailView | null,
  owner: boolean,
  selected: string | null,
) {
  const key = review
    ? "workspace:v1:review-read:" + (owner ? "owner" : "reviewer") + ":" + review.id
    : "";
  const [read, setRead] = useState<{
    key: string;
    times: Record<string, number>;
  }>();
  useEffect(() => {
    if (!key) return;
    function update() {
      setRead({ key, times: stored(key) });
    }
    const sync = (e: StorageEvent) => {
      if (e.key === key) update();
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("storage", sync);
    };
  }, [key]);
  const unread = useMemo(() => {
    const ids = new Set<string>();
    if (review && read?.key === key)
      for (const item of review.items)
        if (incomingAt(item, owner) > (read.times[item.id] || 0))
          ids.add(item.id);
    return ids;
  }, [key, read, review, owner]);
  useEffect(() => {
    if (!review || !selected || !unread.has(selected)) return;
    const item = review.items.find((i) => i.id === selected);
    if (!item) return;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      const times = { ...read?.times, ...stored(key) };
      times[selected] = Math.max(times[selected] || 0, incomingAt(item, owner));
      try {
        localStorage.setItem(key, JSON.stringify(times));
      } catch {
        /* 禁止持久化时仅本次有效 */
      }
      setRead({ key, times });
    }, 750);
    return () => clearTimeout(timer);
  }, [review, selected, key, owner, unread, read]);
  return unread;
}
