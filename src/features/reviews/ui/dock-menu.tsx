"use client";

import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";
import { useDockPosition } from "./use-dock-position";
import { useEffect, useEffectEvent, type ReactNode, type RefObject } from "react";

/**
 * 悬浮工具栏共用上浮折叠菜单（演讲模式与审阅工具栏同源）：
 * 紧凑 28 px 选项行、纯白底与悬浮阴影（无外描边），支持键盘上下切换、点击外部收起与 Esc 还原焦点。
 */
export function DockMenu({
  label,
  id,
  palette = false,
  align = "center",
  triggerRef,
  onClose,
  children,
}: {
  label: string;
  id?: string;
  palette?: boolean;
  align?: "center" | "end";
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const menuRef = useDockPosition(triggerRef, true, align);
  const dismiss = useEffectEvent(onClose);

  useEffect(() => {
    const node = menuRef.current;
    if (!node) return;
    const initial =
      node.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)') ??
      node.querySelector<HTMLElement>(
        '[role^="menuitem"]:not(:disabled), button:not(:disabled)',
      );
    const release = bindScrollBoundary(node);
    const releaseTrigger = triggerRef.current && bindScrollBoundary(triggerRef.current, node);
    initial?.focus({ preventScroll: true });

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (node?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      dismiss();
    }
    function onBlur() {
      dismiss();
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      release();
      releaseTrigger?.();
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [menuRef, triggerRef]);

  return (
    <div
      ref={menuRef}
      id={id}
      aria-orientation={palette ? "horizontal" : "vertical"}
      role="menu"
      aria-label={label}
      data-density="compact"
      className={palette ? "dock-color-popover animate-fade-in" : "dock-menu option-list animate-fade-in"}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" || event.key === "Tab") {
          event.preventDefault();
          onClose();
          triggerRef.current?.focus({ preventScroll: true });
          return;
        }
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled), a[href]",
          ),
        );
        if (!items.length) return;
        const current = items.indexOf(document.activeElement as HTMLElement);
        const next = {
          ArrowRight: palette ? (current + 1) % items.length : undefined,
          ArrowLeft: palette ? (current - 1 + items.length) % items.length : undefined,
          ArrowDown: (current + 1) % items.length,
          ArrowUp: (current - 1 + items.length) % items.length,
          Home: 0,
          End: items.length - 1,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        items[next].focus({ preventScroll: true });
        items[next].scrollIntoView({ block: "nearest" });
      }}
    >
      {children}
    </div>
  );
}
