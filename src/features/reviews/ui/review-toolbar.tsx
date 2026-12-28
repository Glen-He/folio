"use client";

import { useState, type ReactNode } from "react";
import { ActionMenu } from "@/shared/ui/action-menu";
import {
  type ReviewDrawTool,
  type ReviewMarkColor,
} from "@/features/reports/viewer/report-review-protocol";
import {
  IconArrowUpRight,
  IconBookmark,
  IconEllipse,
  IconEye,
  IconEyeOff,
  IconMoreHorizontal,
  IconPen,
  IconPin,
  IconPointer,
  IconRect,
  IconRedo,
  IconTrash,
  IconUndo,
} from "@/shared/ui/icons";
import { ReviewColorPicker } from "./review-color-picker";

const shortcuts: Partial<Record<ReviewDrawTool, string>> = {
  rect: "R",
  ellipse: "O",
  arrow: "A",
  freehand: "P",
  pin: "M",
};

const SELECT_TOOL: {
  id: ReviewDrawTool;
  label: string;
  icon: ReactNode;
} = {
  id: "pointer",
  label: "选择",
  icon: <IconPointer className="h-4 w-4 shrink-0" />,
};

const SHAPE_TOOLS: {
  id: ReviewDrawTool;
  label: string;
  icon: ReactNode;
}[] = [
  {
    id: "rect",
    label: "方框",
    icon: <IconRect className="h-4 w-4 shrink-0" />,
  },
  {
    id: "ellipse",
    label: "圆圈",
    icon: <IconEllipse className="h-4 w-4 shrink-0" />,
  },
  {
    id: "arrow",
    label: "箭头",
    icon: <IconArrowUpRight className="h-4 w-4 shrink-0" />,
  },
  {
    id: "freehand",
    label: "画笔",
    icon: <IconPen className="h-4 w-4 shrink-0" />,
  },
  {
    id: "pin",
    label: "图钉",
    icon: <IconPin className="h-4 w-4 shrink-0" />,
  },
];

/** 底部居中截图式标注工具条：连续绘制、单圆点色板、撤销/重做、清除与标注显隐。 */
export function ReviewDrawingToolbar({
  tool,
  color,
  collapsed = false,
  chapterMenu,
  showMarks,
  canUndo,
  canRedo,
  hasDraft,
  onToolChange,
  onColorChange,
  onToggleShowMarks,
  onUndo,
  onRedo,
  onClearDraft,
  onAddSectionComment,
}: {
  tool: ReviewDrawTool;
  color: ReviewMarkColor;
  collapsed?: boolean;
  chapterMenu: ReactNode;
  showMarks: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasDraft: boolean;
  onToolChange: (tool: ReviewDrawTool) => void;
  onColorChange: (color: ReviewMarkColor) => void;
  onToggleShowMarks: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClearDraft: () => void;
  onAddSectionComment: () => void;
}) {
  const [more, setMore] = useState<HTMLButtonElement | null>(null);
  return (
    <div
      className="review-toolbar"
      data-collapsed={collapsed ? "true" : undefined}
      role="toolbar"
      aria-label="审阅标注工具栏"
    >
      <button
        type="button"
        data-hint="选择 · V"
        aria-pressed={tool === SELECT_TOOL.id}
        onClick={() => onToolChange(SELECT_TOOL.id)}
        className="review-tool-btn"
      >
        {SELECT_TOOL.icon}
        <span>{SELECT_TOOL.label}</span>
      </button>

      <span className="review-tool-divider" aria-hidden="true" />

      {SHAPE_TOOLS.map((item) => (
        <button
          key={item.id}
          data-hint={`${item.label} · ${shortcuts[item.id]}`}
          type="button"
          aria-pressed={tool === item.id}
          onClick={() => onToolChange(item.id)}
          className="review-tool-btn"
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}

      <span className="review-tool-divider" aria-hidden="true" />

      <ReviewColorPicker color={color} onChange={onColorChange} />

      <span className="review-tool-divider" aria-hidden="true" />

      <button
        type="button"
        disabled={!canUndo}
        onClick={onUndo}
        data-hint="撤销 · ⌘/Ctrl Z"
        aria-label="撤销"
        className="review-tool-icon-btn"
      >
        <IconUndo className="h-4 w-4" />
      </button>
      <button
        type="button"
        disabled={!canRedo}
        onClick={onRedo}
        data-hint="重做 · ⇧ ⌘/Ctrl Z"
        aria-label="重做"
        className="review-tool-icon-btn"
      >
        <IconRedo className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="更多标注操作"
        aria-haspopup="menu"
        aria-expanded={!!more}
        data-hint={showMarks ? "更多操作 · 按住 H 查看原文" : "标注已隐藏"}
        className="review-tool-icon-btn"
        onClick={(e) => setMore(more ? null : e.currentTarget)}
      >
        {showMarks ? (
          <IconMoreHorizontal className="h-4 w-4" />
        ) : (
          <IconEyeOff className="h-4 w-4" />
        )}
      </button>
      {more && (
        <ActionMenu anchor={more} close={() => setMore(null)}>
          <button
            type="button"
            role="menuitem"
            className="action-menu-item"
            onClick={() => {
              setMore(null);
              onToggleShowMarks();
            }}
          >
            {showMarks ? <IconEyeOff /> : <IconEye />}
            {showMarks ? "隐藏页面标注" : "显示页面标注"}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!hasDraft}
            className="action-menu-item"
            data-tone="danger"
            onClick={() => {
              setMore(null);
              onClearDraft();
            }}
          >
            <IconTrash />
            清除当前标注
          </button>
        </ActionMenu>
      )}

      <span className="review-tool-divider" aria-hidden="true" />

      <button
        type="button"
        data-hint="章节 / 整篇"
        onClick={onAddSectionComment}
        className="review-tool-btn review-section-action"
      >
        <IconBookmark className="h-4 w-4 shrink-0" />
        <span>章节 / 整篇</span>
      </button>
      {chapterMenu}
    </div>
  );
}
