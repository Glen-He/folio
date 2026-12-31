"use client";

import { useAnchoredPopover } from "./use-anchored-popover";
import { useEffectEvent, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

// 按触发器在视口中的实际位置展开，避免审阅列表、悬浮栏或工具栏裁剪菜单。
export function ActionMenu({
  anchor,
  compact = false,
  scrollRef,
  align = "end",
  offset = 6,
  label,
  className = "",
  children,
  close,
}: {
  anchor: HTMLButtonElement;
  compact?: boolean;
  scrollRef?: RefObject<HTMLElement | null>;
  align?: "start" | "center" | "end";
  offset?: number;
  label?: string;
  className?: string;
  children: ReactNode;
  close: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(close);
  const initialized = useRef(false);
  useAnchoredPopover(anchor, panel, true, {
    align, gap: offset, scrollRef,
    onPosition() {
      const node = panel.current;
      if (!node || initialized.current) return;
      initialized.current = true;
      const initial =
        node.querySelector<HTMLElement>('[aria-current="true"]:not(:disabled)') ??
        node.querySelector<HTMLElement>("button:enabled, a[href]") ?? node;
      initial.focus({ preventScroll: true });
      initial.scrollIntoView({ block: "nearest" });
    },
  });
  useLayoutEffect(() => {
    const node = panel.current!;
    const anchorTop = anchor.getBoundingClientRect().top;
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
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", onBlur);
    return () => {
      initialized.current = false;
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", onBlur);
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
      tabIndex={-1}
      style={{ visibility: "hidden" }}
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
