"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  type ReviewDrawTool,
  type ReviewMarkColor,
} from "@/features/reports/viewer/report-review-protocol";
import {
  IconArrowUpRight,
  IconBookmark,
  IconCheck,
  IconChevronDown,
  IconEllipse,
  IconEye,
  IconEyeOff,
  IconLogOut,
  IconMoreHorizontal,
  IconPen,
  IconPin,
  IconPointer,
  IconRect,
  IconRedo,
  IconTrash,
  IconUndo,
} from "@/shared/ui/icons";
import { DockMenu } from "./dock-menu";
import { ReviewColorPicker } from "./review-color-picker";

type ShapeToolId = "rect" | "ellipse";
type ReviewPopover = "shape" | "more" | null;

const SHAPE_OPTIONS: ReadonlyArray<{
  id: ShapeToolId;
  label: string;
  icon: (className?: string) => ReactNode;
}> = [
  {
    id: "rect",
    label: "方框",
    icon: (cls = "size-4") => <IconRect className={cls} />,
  },
  {
    id: "ellipse",
    label: "圆圈",
    icon: (cls = "size-4") => <IconEllipse className={cls} />,
  },
];

function isShapeTool(tool: ReviewDrawTool): tool is ShapeToolId {
  return tool === "rect" || tool === "ellipse";
}

/**
 * 底部居中审阅标注工具栏（与演讲模式控场栏共用 Figma / Apple Freeform 悬浮工具栏体系）：
 * - 左侧与演讲控场栏一致配备 `[ ‹ 01 / 09 › ]` 章节翻页与页码目录入口，纯白短阴影无外描边、全程 0 px 跳动；
 * - 形状（方框 / 圆圈）折叠为左开关 + 右箭头菜单；箭头独立成钮便于扩展；末端配备退出审阅图标。
 */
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
  onExitReview,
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
  onExitReview: () => void;
}) {
  const [lastShape, setLastShape] = useState<ShapeToolId>("rect");
  const [openMenu, setOpenMenu] = useState<ReviewPopover>(null);
  const shapeCaretRef = useRef<HTMLButtonElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);

  const shapeActive = isShapeTool(tool);
  const activeShapeId: ShapeToolId = shapeActive ? tool : lastShape;
  const activeShape =
    SHAPE_OPTIONS.find((item) => item.id === activeShapeId) ?? SHAPE_OPTIONS[0];

  function toggleMenu(next: Exclude<ReviewPopover, null>) {
    setOpenMenu((current) => (current === next ? null : next));
  }

  function pickShape(next: ShapeToolId) {
    setLastShape(next);
    onToolChange(next);
    setOpenMenu(null);
  }

  return (
    <div
      className="review-toolbar"
      data-collapsed={collapsed ? "true" : undefined}
      role="toolbar"
      aria-label="审阅标注工具栏"
    >
      {/* 左侧：章节翻页与页码目录（与演讲控场栏同源） */}
      {chapterMenu && (
        <>
          {chapterMenu}
          <span className="dock-divider" aria-hidden="true" />
        </>
      )}

      {/* 标注工具组：指针 + 形状折叠（方框/圆圈） + 独立箭头 + 画笔 + 图钉 + 色点 */}
      <div className="dock-group">
        <button
          type="button"
          aria-label="选择"
          data-hint="选择"
          aria-pressed={tool === "pointer"}
          onClick={() => {
            setOpenMenu(null);
            onToolChange("pointer");
          }}
          className="review-tool-icon-btn"
        >
          <IconPointer className="size-4" />
        </button>

        <div className="dock-anchor">
          {openMenu === "shape" && (
            <DockMenu
              label="形状工具"
              triggerRef={shapeCaretRef}
              onClose={() => setOpenMenu(null)}
            >
              {SHAPE_OPTIONS.map((item) => {
                const selected = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    className="dock-menu-item"
                    onClick={() => pickShape(item.id)}
                  >
                    {item.icon("dock-menu-icon")}
                    <span className="dock-menu-label">{item.label}</span>
                    <IconCheck
                      className={`dock-menu-check${selected ? "" : " invisible"}`}
                    />
                  </button>
                );
              })}
            </DockMenu>
          )}
          <div
            className="dock-split"
            data-active={shapeActive || undefined}
            data-open={openMenu === "shape" || undefined}
          >
            <button
              type="button"
              className="dock-split-main"
              aria-label={activeShape.label}
              aria-pressed={shapeActive}
              data-hint={openMenu === "shape" ? undefined : activeShape.label}
              onClick={() => {
                setOpenMenu(null);
                onToolChange(shapeActive ? "pointer" : activeShapeId);
              }}
            >
              {activeShape.icon("size-4")}
            </button>
            <button
              ref={shapeCaretRef}
              type="button"
              className="dock-split-caret"
              aria-label="切换形状工具"
              aria-haspopup="menu"
              aria-expanded={openMenu === "shape"}
              onClick={() => toggleMenu("shape")}
            >
              <IconChevronDown className="size-3" />
            </button>
          </div>
        </div>

        <button
          type="button"
          aria-label="箭头"
          data-hint="箭头"
          aria-pressed={tool === "arrow"}
          onClick={() => {
            setOpenMenu(null);
            onToolChange(tool === "arrow" ? "pointer" : "arrow");
          }}
          className="review-tool-icon-btn"
        >
          <IconArrowUpRight className="size-4" />
        </button>

        <button
          type="button"
          aria-label="画笔"
          data-hint="画笔"
          aria-pressed={tool === "freehand"}
          onClick={() => {
            setOpenMenu(null);
            onToolChange(tool === "freehand" ? "pointer" : "freehand");
          }}
          className="review-tool-icon-btn"
        >
          <IconPen className="size-4" />
        </button>

        <button
          type="button"
          aria-label="图钉"
          data-hint="图钉"
          aria-pressed={tool === "pin"}
          onClick={() => {
            setOpenMenu(null);
            onToolChange(tool === "pin" ? "pointer" : "pin");
          }}
          className="review-tool-icon-btn"
        >
          <IconPin className="size-4" />
        </button>

        <ReviewColorPicker color={color} onChange={onColorChange} />
      </div>

      <span className="dock-divider" aria-hidden="true" />

      {/* 编辑历史组：撤销 + 重做 */}
      <div className="dock-group">
        <button
          type="button"
          disabled={!canUndo}
          onClick={() => {
            setOpenMenu(null);
            onUndo();
          }}
          data-hint={canUndo ? "撤销" : undefined}
          aria-label="撤销"
          className="review-tool-icon-btn"
        >
          <IconUndo className="size-4" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={() => {
            setOpenMenu(null);
            onRedo();
          }}
          data-hint={canRedo ? "重做" : undefined}
          aria-label="重做"
          className="review-tool-icon-btn"
        >
          <IconRedo className="size-4" />
        </button>
      </div>

      <span className="dock-divider" aria-hidden="true" />

      {/* 章节批注、更多操作与退出审阅 */}
      <div className="dock-group">
        <button
          type="button"
          aria-label="章节 / 整篇"
          data-hint="章节 / 整篇"
          onClick={() => {
            setOpenMenu(null);
            onAddSectionComment();
          }}
          className="review-tool-icon-btn"
        >
          <IconBookmark className="size-4" />
        </button>
        <div className="dock-anchor">
          {openMenu === "more" && (
            <DockMenu
              label="更多标注操作"
              align="end"
              triggerRef={moreTriggerRef}
              onClose={() => setOpenMenu(null)}
            >
              <button
                type="button"
                role="menuitem"
                className="dock-menu-item"
                onClick={() => {
                  setOpenMenu(null);
                  onToggleShowMarks();
                }}
              >
                {showMarks ? (
                  <IconEyeOff className="dock-menu-icon" />
                ) : (
                  <IconEye className="dock-menu-icon" />
                )}
                <span className="dock-menu-label">
                  {showMarks ? "隐藏页面标注" : "显示页面标注"}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!hasDraft}
                data-tone="danger"
                className="dock-menu-item"
                onClick={() => {
                  setOpenMenu(null);
                  onClearDraft();
                }}
              >
                <IconTrash className="dock-menu-icon" />
                <span className="dock-menu-label">清除当前标注</span>
              </button>
            </DockMenu>
          )}
          <button
            ref={moreTriggerRef}
            type="button"
            aria-label="更多标注操作"
            aria-haspopup="menu"
            aria-expanded={openMenu === "more"}
            data-hint={
              openMenu === "more"
                ? undefined
                : showMarks
                  ? "更多操作"
                  : "标注已隐藏"
            }
            className="review-tool-icon-btn"
            onClick={() => toggleMenu("more")}
          >
            {showMarks ? (
              <IconMoreHorizontal className="size-4" />
            ) : (
              <IconEyeOff className="size-4" />
            )}
          </button>
        </div>
        <button
          type="button"
          className="review-tool-icon-btn"
          aria-label="退出审阅"
          data-hint="退出审阅"
          onClick={() => {
            setOpenMenu(null);
            onExitReview();
          }}
        >
          <IconLogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}
