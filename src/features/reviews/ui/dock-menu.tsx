"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/**
 * 悬浮工具栏共用上浮折叠菜单（演讲模式与审阅工具栏同源）：
 * 紧凑 28 px 选项行、纯白底与悬浮阴影（无外描边），支持键盘上下切换、点击外部收起与 Esc 还原焦点。
 */
export function DockMenu({
  label,
  align = "center",
  triggerRef,
  onClose,
  children,
}: {
  label: string;
  align?: "center" | "end";
  triggerRef?: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = menuRef.current;
    if (!node) return;
    const initial =
      node.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)') ??
      node.querySelector<HTMLElement>(
        '[role^="menuitem"]:not(:disabled), button:not(:disabled)',
      );
    initial?.focus({ preventScroll: true });

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (node?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    }
    function onBlur() {
      onClose();
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [onClose, triggerRef]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      data-density="compact"
      className={`dock-menu option-list animate-fade-in${align === "end" ? " dock-menu-end" : ""}`}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" || event.key === "Tab") {
          event.preventDefault();
          onClose();
          triggerRef?.current?.focus({ preventScroll: true });
          return;
        }
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled), a[href]",
          ),
        );
        if (!items.length) return;
        const current = items.indexOf(document.activeElement as HTMLElement);
        if (event.key === "ArrowDown") {
          event.preventDefault();
          items[(current + 1 + items.length) % items.length]?.focus({
            preventScroll: true,
          });
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          items[(current - 1 + items.length) % items.length]?.focus({
            preventScroll: true,
          });
        } else if (event.key === "Home") {
          event.preventDefault();
          items[0]?.focus({ preventScroll: true });
        } else if (event.key === "End") {
          event.preventDefault();
          items[items.length - 1]?.focus({ preventScroll: true });
        }
      }}
    >
      {children}
    </div>
  );
}
