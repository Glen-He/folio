"use client";

import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";
import { useEffectEvent, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// 按触发器在视口中的实际位置展开，避免审阅列表、悬浮栏或工具栏裁剪菜单。
export function ActionMenu({
  anchor,
  compact = false,
  align = "end",
  offset = 6,
  label,
  className = "",
  children,
  close,
}: {
  anchor: HTMLButtonElement;
  compact?: boolean;
  align?: "start" | "center" | "end";
  offset?: number;
  label?: string;
  className?: string;
  children: ReactNode;
  close: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(close);
  useLayoutEffect(() => {
    const node = panel.current!;
    let anchorTop: number;
    function layout() {
      const r = anchor.getBoundingClientRect();
      anchorTop = r.top;
      const below = innerHeight - r.bottom - (offset + 8);
      const above = r.top - (offset + 8);
      const up = below < node.scrollHeight && above > below;
      node.style.maxHeight = Math.max(0, up ? above : below) + "px";
      const rawLeft =
        align === "start"
          ? r.left
          : align === "center"
            ? r.left + r.width / 2 - node.offsetWidth / 2
            : r.right - node.offsetWidth;
      const maxLeft = Math.max(8, innerWidth - 8 - node.offsetWidth);
      node.style.left = Math.min(maxLeft, Math.max(8, rawLeft)) + "px";
      node.style.top =
        (up ? r.top - node.offsetHeight - offset : r.bottom + offset) + "px";
    }
    // 菜单外的滚动仍由原层级处理。
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!node.contains(target) && !anchor.contains(target)) dismiss();
    }
    function onScroll(event: Event) {
      if (
        event.target instanceof Node &&
        event.target.contains(anchor) &&
        anchor.getBoundingClientRect().top !== anchorTop
      )
        dismiss();
    }
    function onBlur() {
      dismiss();
    }
    layout();
    const initial =
      node.querySelector<HTMLElement>('[aria-current="true"]') ??
      node.querySelector<HTMLElement>("button:enabled, a[href]");
    initial?.focus({ preventScroll: true });
    initial?.scrollIntoView({ block: "nearest" });
    const releaseMenu = bindScrollBoundary(node);
    const releaseTrigger = bindScrollBoundary(anchor, node);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", layout);
    return () => {
      releaseMenu();
      releaseTrigger();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", layout);
      if (
        anchor.isConnected &&
        node.contains(document.activeElement) &&
        document.hasFocus()
      )
        anchor.focus({ preventScroll: true });
    };
  }, [anchor, align, offset]);
  return createPortal(
    <div
      role="menu"
      aria-label={label}
      data-density={compact ? "compact" : undefined}
      ref={panel}
      className={`action-menu option-list${className ? ` ${className}` : ""}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        const options = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            "button:enabled, a[href]",
          ),
        );
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          close();
          return;
        }
        const index = options.indexOf(document.activeElement as HTMLElement);
        const to = {
          ArrowDown: index + 1,
          ArrowUp: index - 1,
          Home: 0,
          End: options.length - 1,
        }[e.key];
        if (to !== undefined) {
          e.preventDefault();
          options[(to + options.length) % options.length]?.focus();
        }
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
