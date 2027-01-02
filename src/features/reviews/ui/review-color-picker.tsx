"use client";

import { ToolButton } from "@/shared/ui/tool-bar";
import { useId, useState } from "react";
import {
  REVIEW_MARK_COLORS,
  type ReviewMarkColor,
} from "@/features/report-protocol/report-review-protocol";
import { ActionChoice, ActionChoices } from "@/shared/ui/action-menu";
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

  return (
    <div className="review-color-picker">
      <DockMenu
        label="标注颜色"
        palette
        open={open}
        onOpenChange={setOpen}
        trigger={
          <ToolButton
            aria-label="选择标注颜色"
            aria-describedby={`${id}-current`}
            hint={open ? undefined : "标注颜色"}
            className="dock-color-trigger"
          >
            <span id={`${id}-current`} className="sr-only">
              当前为{labels[color]}
            </span>
            <span
              className="dock-color-trigger-dot"
              style={{ backgroundColor: REVIEW_MARK_COLORS[color] }}
            />
          </ToolButton>
        }
      >
        <ActionChoices value={color}>
          {colors.map((key) => (
            <ActionChoice
              key={key}
              value={key}
              aria-label={labels[key]}
              className="dock-color-swatch"
              onClick={() => {
                onChange(key);
              }}
            >
              <span style={{ backgroundColor: REVIEW_MARK_COLORS[key] }}>
                {color === key && <IconCheck className="size-3.5" />}
              </span>
            </ActionChoice>
          ))}
        </ActionChoices>
      </DockMenu>
    </div>
  );
}
