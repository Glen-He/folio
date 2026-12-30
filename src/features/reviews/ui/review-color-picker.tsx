"use client";

import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";
import { useEffect, useId, useRef, useState } from "react";
import {
  REVIEW_MARK_COLORS,
  type ReviewMarkColor,
} from "@/features/reports/viewer/report-review-protocol";
import { IconCheck } from "@/shared/ui/icons";

const labels: Record<ReviewMarkColor, string> = {
  danger: "朱红",
  warning: "橙色",
  rose: "玫红",
  magenta: "洋红",
  purple: "紫色",
  indigo: "靛蓝",
  accent: "蓝色",
};
const colors = Object.keys(REVIEW_MARK_COLORS) as ReviewMarkColor[];

export function ReviewColorPicker({
  color,
  onChange,
}: {
  color: ReviewMarkColor;
  onChange: (color: ReviewMarkColor) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const panel = menu.current;
    panel?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
    function closeOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function dismiss() {
      setOpen(false);
    }
    const picker = root.current;
    const release = picker && panel ? bindScrollBoundary(picker, panel) : undefined;
    document.addEventListener("pointerdown", closeOutside);
    window.addEventListener("blur", dismiss);
    return () => {
      release?.();
      document.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("blur", dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={root}
      className="review-color-picker"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label="选择标注颜色"
        aria-describedby={`${id}-current`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? id : undefined}
        data-hint={open ? undefined : "标注颜色"}
        className="dock-color-trigger"
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }
        }}
      >
        <span id={`${id}-current`} className="sr-only">当前为{labels[color]}</span>
        <span
          className="dock-color-trigger-dot"
          style={{ backgroundColor: REVIEW_MARK_COLORS[color] }}
        />
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label="标注颜色"
          aria-orientation="horizontal"
          className="dock-color-popover animate-fade-in"
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape") {
              event.preventDefault();
              close();
              return;
            }
            const items = Array.from(event.currentTarget.querySelectorAll("button"));
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = {
              Home: 0,
              End: items.length - 1,
              ArrowLeft: index - 1,
              ArrowRight: index + 1,
              ArrowUp: index - 1,
              ArrowDown: index + 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            items[(next + items.length) % items.length]?.focus({ preventScroll: true });
          }}
        >
          {colors.map((key) => (
            <button
              key={key}
              type="button"
              role="menuitemradio"
              tabIndex={-1}
              aria-checked={key === color}
              aria-label={labels[key]}
              className="dock-color-swatch"
              onClick={() => {
                onChange(key);
                close();
              }}
            >
              <span style={{ backgroundColor: REVIEW_MARK_COLORS[key] }}>
                {color === key && <IconCheck className="size-3.5" />}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
