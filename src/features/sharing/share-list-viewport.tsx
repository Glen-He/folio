"use client";

import { useRef, useEffect, type ReactNode, type RefObject } from "react";
import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";

// 分享列表独立滚动，短列表和两端也不把滚轮交给外层弹窗或管理页。
export function ShareListViewport({
  children,
  className,
  listRef,
}: {
  children: ReactNode;
  className: string;
  listRef?: RefObject<HTMLDivElement | null>;
}) {
  const localRef = useRef<HTMLDivElement>(null);
  const viewport = listRef ?? localRef;
  useEffect(() => {
    if (viewport.current) return bindScrollBoundary(viewport.current);
  }, [viewport]);
  return (
    <div
      ref={viewport}
      className={`overflow-y-auto overscroll-none ${className}`}
    >
      {children}
    </div>
  );
}
