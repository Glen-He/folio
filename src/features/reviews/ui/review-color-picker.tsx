"use client";

import { useId, useRef, useState } from "react";
import {
  REVIEW_MARK_COLORS,
  type ReviewMarkColor,
} from "@/features/reports/viewer/report-review-protocol";
import { DockMenu } from "./dock-menu";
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
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <div className="review-color-picker">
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
        <DockMenu
          id={id}
          label="标注颜色"
          palette
          triggerRef={trigger}
          onClose={() => setOpen(false)}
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
        </DockMenu>
      )}
    </div>
  );
}
