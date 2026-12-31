"use client";

import { useAnchoredPopover } from "./use-anchored-popover";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconChevronDown } from "@/shared/ui/icons";

type SelectMenuOption<T extends string | number> = {
  value: T;
  label: string;
};

/**
 * 项目统一的单选下拉菜单：保持原生 select 的键盘语义，同时避免浏览器系统菜单破坏视觉一致性。
 *
 * 面板必须 portal 到 body 用 fixed 定位，不能留在触发器原位：Modal body 的
 * overflow-y: auto（滚动容器裁切越出后代）、`.security-modal` 的 overflow: hidden
 * 和 `.animate-fade-up` 的 fill-mode: both（最终关键帧让弹窗常驻 transform，
 * 成为 fixed 的包含块、劫持坐标）都会破坏定位或直接裁掉面板。
 * 下方空间不足时自动向上弹出；两侧都不足时按可用空间给 maxHeight 走内部滚动。
 */
export function SelectMenu<T extends string | number>({
  id,
  value,
  options,
  onChange,
  disabled = false,
  variant = "field",
  active = false,
}: {
  id?: string;
  value: T;
  options: Array<SelectMenuOption<T>>;
  onChange: (value: T) => void;
  disabled?: boolean;
  variant?: "field" | "toolbar" | "panel";
  active?: boolean;
}) {
  const generatedId = useId();
  const controlId = id ?? `select-menu-${generatedId}`;
  const listboxId = `${controlId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const pendingReveal = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      // 面板已 portal 到 body，不在 rootRef 内，需要单独判断包含关系
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function revealOption() {
    const panel = panelRef.current;
    const index = pendingReveal.current;
    if (!panel || panel.style.visibility !== "visible" || index === null) return;
    pendingReveal.current = null;
    const option = panel.children[index];
    if (!option) return;
    const row = option.getBoundingClientRect();
    const top = panel.getBoundingClientRect().top + panel.clientTop;
    const bottom = top + panel.clientHeight;
    if (row.top < top) panel.scrollTop += row.top - top;
    else if (row.bottom > bottom) panel.scrollTop += row.bottom - bottom;
  }

  useAnchoredPopover(triggerRef, panelRef, open, { matchWidth: true, onPosition: revealOption });

  // 滚轮可以使活动项离开视野。每次键盘导航都定位，首次展开则等浮层就绪。
  function navigateTo(index: number) {
    setActiveIndex(index);
    pendingReveal.current = index;
    revealOption();
  }

  function openMenu(index = selectedIndex) {
    // Safari 点击按钮默认不聚焦，展开时确保方向键和 Esc 交给当前菜单。
    triggerRef.current?.focus({ preventScroll: true });
    navigateTo(index);
    setOpen(true);
  }

  function closeMenu({ restoreFocus = false } = {}) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function commit(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    closeMenu({ restoreFocus: true });
  }

  function moveActive(delta: number) {
    if (options.length) navigateTo((activeIndex + delta + options.length) % options.length);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "Escape") {
      if (!open) return;
      event.preventDefault();
      // 阻止冒泡到 Modal 挂在 window 上的 Esc 监听，否则一次 Esc 会同时关掉下拉与整个弹窗
      event.stopPropagation();
      closeMenu({ restoreFocus: true });
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openMenu();
      else moveActive(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const index = event.key === "Home" ? 0 : options.length - 1;
      if (!open) openMenu(index);
      else navigateTo(index);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) commit(activeIndex);
      else openMenu();
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const query = event.key.toLocaleLowerCase();
      const match = options.findIndex((option) =>
        option.label.toLocaleLowerCase().startsWith(query),
      );
      if (match >= 0) {
        event.preventDefault();
        if (open) navigateTo(match);
        else commit(match);
      }
    }
  }

  const selected = options[selectedIndex];
  const triggerClass =
    variant === "panel"
      ? `flex h-[var(--control-height-row)] w-full items-center justify-between gap-2 rounded-[var(--radius-pill)] border px-3 text-left type-control-sm outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
          open
            ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]"
            : active
              ? "border-transparent bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent-soft-hover)]"
              : "border-transparent bg-[var(--control-bg)] text-[var(--text-primary)] hover:bg-[var(--control-hover)]"
        }`
      : variant === "toolbar"
        ? `flex h-[var(--control-height)] w-full items-center justify-between gap-2 rounded-[var(--radius-pill)] border px-3.5 text-left type-control outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
            open
              ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]"
              : active
                ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] enabled:hover:bg-[var(--accent-soft-hover)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] enabled:hover:border-[var(--border-hover)]"
          }`
        : `flex h-[var(--field-height-row)] w-full items-center justify-between rounded-[var(--radius-control)] border bg-[var(--surface)] px-3 text-left type-input text-[var(--text-primary)] outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
            open
              ? "border-[var(--accent)]"
              : "border-[var(--border-control)] hover:border-[var(--border-hover)]"
          }`;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-activedescendant={open ? `${listboxId}-option-${activeIndex}` : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onKeyDown}
        className={triggerClass}
      >
        <span className="truncate">{selected?.label ?? ""}</span>
        <IconChevronDown
          className={`h-[14px] w-[14px] shrink-0 transition-transform duration-150 ${
            (variant === "toolbar" || variant === "panel") && active && !open
              ? "text-[var(--accent-text)]"
              : "text-[var(--icon-muted)]"
          } ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={listboxId}
            role="listbox"
            aria-labelledby={controlId}
            className="option-list min-w-[min(150px,90vw)] animate-fade-in z-[var(--z-popover)] overflow-y-auto overscroll-none rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-popover)]"
            style={{ position: "fixed", visibility: "hidden" }}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              return (
                <button
                  key={String(option.value)}
                  id={`${listboxId}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  onPointerMove={(event) => {
                    if (event.pointerType !== "touch" && !isActive) setActiveIndex(index);
                  }}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => commit(index)}
                  className={`flex w-full items-center justify-between gap-2 px-2.5 text-left type-control-sm transition-colors ${
                    isSelected
                      ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]"
                      : isActive
                        ? "bg-[var(--control-bg)] text-[var(--text-primary)]"
                        : "text-[var(--text-primary)]"
                  }`}
                >
                  <span className="min-w-0">{option.label}</span>
                  <IconCheck className={`h-[14px] w-[14px] shrink-0${isSelected ? "" : " invisible"}`} />
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
