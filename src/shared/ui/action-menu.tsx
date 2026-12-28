"use client";

import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";
import { useEffectEvent, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// 按触发器在视口中的实际位置展开，避免审阅列表、悬浮栏或工具栏裁剪菜单。
export function ActionMenu({
  anchor,
  compact = false,
  label,
  children,
  close,
}: {
  anchor: HTMLButtonElement;
  compact?: boolean;
  label?: string;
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
      const below = innerHeight - r.bottom - 14;
      const above = r.top - 14;
      const up = below < node.scrollHeight && above > below;
      node.style.maxHeight = Math.max(0, up ? above : below) + "px";
      node.style.left =
        Math.max(8, Math.min(innerWidth - 8, r.right) - node.offsetWidth) +
        "px";
      node.style.top =
        (up ? r.top - node.offsetHeight - 6 : r.bottom + 6) + "px";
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
      node.querySelector<HTMLElement>("button:enabled");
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
  }, [anchor]);
  return createPortal(
    <div
      role="menu"
      aria-label={label}
      data-density={compact ? "compact" : undefined}
      ref={panel}
      className="action-menu option-list"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        const options = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
        );
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          close();
          return;
        }
        const index = options.indexOf(
          document.activeElement as HTMLButtonElement,
        );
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
