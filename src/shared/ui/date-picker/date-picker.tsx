"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAnchoredPopover } from "../use-anchored-popover";
import { createPortal } from "react-dom";
import {
  IconCalendar,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
} from "@/shared/ui/icons";

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toYMD(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseYMD(v: string) {
  const d = new Date(`${v}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * 现代轻量日期选择器：Filled 触发器 + 弹出月历
 * 值格式 yyyy-mm-dd；点击外部 / Esc 关闭。
 *
 * 弹层必须 portal 到 body 用 fixed 定位，不能留在原位：Modal body 的
 * overflow-y: auto（滚动容器会裁切越出的后代）和 .animate-fade-up 的
 * fill-mode: both（最终关键帧让弹窗常驻 transform，成为 fixed 的包含块、
 * 劫持坐标）都会破坏定位。placement 只是首选方向，该侧放不下时自动换边。
 */
export function DatePicker({
  value,
  onChange,
  error,
  placeholder = "选择日期",
  className = "",
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState<"days" | "years">("days");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const parsedValue = parseYMD(value);
  const [today, setToday] = useState(() => toYMD(new Date()));
  const [view, setView] = useState(() => {
    const initial = parseYMD(value) ?? new Date();
    return {
      y: initial.getFullYear(),
      m: initial.getMonth(),
    };
  });

  function toggleOpen() {
    if (!open) {
      const now = new Date();
      const d = parseYMD(value) ?? now;
      triggerRef.current?.focus({ preventScroll: true });
      setToday(toYMD(now));
      setView({ y: d.getFullYear(), m: d.getMonth() });
      setPicker("days");
    }
    setOpen((current) => !current);
  }

  /** 关闭弹层并把焦点还给触发器（选日期 / 清除 / Esc）；点击外部关闭时不抢焦点 */
  const closeWithFocusRestore = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useAnchoredPopover(triggerRef, popRef, open);

  // 点击外部 / Esc 关闭；Tab 在弹层内循环（portal 后弹层不在 Modal 焦点圈内）
  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      const target = e.target as Node;
      // 弹层已 portal 到 body，不在 rootRef 内，需要单独包含
      if (rootRef.current?.contains(target)) return;
      if (popRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented) return;
      if (e.key === "Escape") {
        // 阻止事件继续传到 Modal 挂在 window 上的监听，否则整个弹窗一起被关
        e.preventDefault();
        e.stopPropagation();
        closeWithFocusRestore();
        return;
      }
      if (e.key !== "Tab") return;
      const pop = popRef.current;
      if (!pop) return;
      const focusables = Array.from(
        pop.querySelectorAll<HTMLElement>("button:not([disabled])"),
      );
      if (focusables.length === 0) return;
      const active = document.activeElement as HTMLElement | null;
      const index = active ? focusables.indexOf(active) : -1;
      const fromTrigger = active === triggerRef.current;
      if (index === -1 && !fromTrigger) return; // 焦点在别处：交给 Modal 焦点圈
      if (fromTrigger && e.shiftKey) {
        setOpen(false);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (fromTrigger) {
        focusables[0].focus();
        return;
      }
      const nextIndex = e.shiftKey
        ? index === 0
          ? focusables.length - 1
          : index - 1
        : index === focusables.length - 1
          ? 0
          : index + 1;
      focusables[nextIndex].focus();
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, closeWithFocusRestore]);

  const startWeekday = new Date(view.y, view.m, 1).getDay();
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...(Array(startWeekday).fill(null) as Array<null>),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  function moveMonth(delta: number) {
    setView((v) => {
      const m = v.m + delta;
      const d = new Date(v.y, m, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  // 年份视图：一次展示 12 年，箭头整组翻页（跨年无需逐月点）
  const yearPage = Math.floor(view.y / 12) * 12;
  const years = Array.from({ length: 12 }, (_, i) => yearPage + i);
  const selectedYear = parsedValue?.getFullYear() ?? null;

  return (
    <div className={`relative ${className}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`project-input date-trigger ${error ? "project-input-error" : ""}`}
      >
        {/* 值格式 yyyy-mm-dd，与主页卡片日期显示一致 */}
        <span
          className={`min-w-0 flex-1 truncate tabular-nums ${value ? "" : "text-[var(--text-secondary)]"}`}
        >
          {value || placeholder}
        </span>
        <IconCalendar className="h-[17px] w-[17px]" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            className="date-pop"
            role="dialog"
            aria-label="选择日期"
            style={{ visibility: "hidden" }}
          >
            <div className="date-pop-head">
              <button
                type="button"
                onClick={() =>
                  picker === "days" ? moveMonth(-1) : setView((v) => ({ ...v, y: v.y - 12 }))
                }
                aria-label={picker === "days" ? "上个月" : "上一组年份"}
                className="date-nav"
              >
                <IconChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPicker((p) => (p === "days" ? "years" : "days"))}
                aria-label={picker === "days" ? "选择年份" : "返回日期选择"}
                className="date-pop-title"
              >
                {picker === "days" ? (
                  <>
                    {view.y} 年 {view.m + 1} 月
                    <IconChevronDown className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    {yearPage} - {yearPage + 11}
                    <IconChevronDown className="h-3.5 w-3.5 date-pop-title-flip" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  picker === "days" ? moveMonth(1) : setView((v) => ({ ...v, y: v.y + 12 }))
                }
                aria-label={picker === "days" ? "下个月" : "下一组年份"}
                className="date-nav"
              >
                <IconChevronRight className="h-4 w-4" />
              </button>
            </div>

            {picker === "days" ? (
              <>
                <div className="date-week">
                  {WEEK.map((w) => (
                    <span key={w}>{w}</span>
                  ))}
                </div>

                <div className="date-grid">
                  {cells.map((d, i) => {
                    if (d === null) return <span key={i} />;
                    const ymd = toYMD(new Date(view.y, view.m, d));
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          onChange(ymd);
                          closeWithFocusRestore();
                        }}
                        className={`date-day ${
                          ymd === value ? "date-day-sel" : ""
                        } ${ymd === today ? "date-day-today" : ""}`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="date-year-grid">
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => {
                      setView((v) => ({ ...v, y }));
                      setPicker("days");
                    }}
                    className={`date-year ${
                      y === selectedYear ? "date-year-sel" : ""
                    }`}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
