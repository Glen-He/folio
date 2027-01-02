"use client";

import { ToolBar, ToolButton } from "@/shared/ui/tool-bar";
import { useState, type ReactNode } from "react";
import {
  type ReviewDrawTool,
  type ReviewMarkColor,
} from "@/features/report-protocol/report-review-protocol";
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
import {
  ActionChoice,
  ActionChoices,
  ActionItem,
} from "@/shared/ui/action-menu";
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

  const shapeActive = isShapeTool(tool);
  const activeShapeId: ShapeToolId = shapeActive ? tool : lastShape;
  const activeShape =
    SHAPE_OPTIONS.find((item) => item.id === activeShapeId) ?? SHAPE_OPTIONS[0];

  function pickShape(next: ShapeToolId) {
    setLastShape(next);
    onToolChange(next);
  }

  return (
    <ToolBar
      className="review-toolbar"
      data-collapsed={collapsed ? "true" : undefined}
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
        <ToolButton
          aria-label="选择"
          hint="选择"
          aria-pressed={tool === "pointer"}
          onClick={() => {
            onToolChange("pointer");
          }}
          className="review-tool-icon-btn"
        >
          <IconPointer className="size-4" />
        </ToolButton>

        <div className="dock-anchor">
          <div
            className="dock-split"
            data-active={shapeActive || undefined}
            data-open={openMenu === "shape" || undefined}
          >
            <ToolButton
              className="dock-split-main"
              aria-label={activeShape.label}
              aria-pressed={shapeActive}
              hint={openMenu === "shape" ? undefined : activeShape.label}
              onClick={() => {
                onToolChange(shapeActive ? "pointer" : activeShapeId);
              }}
            >
              {activeShape.icon("size-4")}
            </ToolButton>
            <DockMenu
              label="形状工具"
              open={openMenu === "shape"}
              onOpenChange={(open) =>
                setOpenMenu((current) =>
                  open ? "shape" : current === "shape" ? null : current,
                )
              }
              trigger={
                <ToolButton
                  type="button"
                  className="dock-split-caret"
                  aria-label="切换形状工具"
                >
                  <IconChevronDown className="size-3" />
                </ToolButton>
              }
            >
              <ActionChoices value={tool}>
                {SHAPE_OPTIONS.map((item) => {
                  const selected = tool === item.id;
                  return (
                    <ActionChoice
                      key={item.id}
                      value={item.id}
                      className="dock-menu-item"
                      onClick={() => pickShape(item.id)}
                    >
                      {item.icon("dock-menu-icon")}
                      <span className="dock-menu-label">{item.label}</span>
                      <IconCheck
                        className={`dock-menu-check${selected ? "" : " invisible"}`}
                      />
                    </ActionChoice>
                  );
                })}
              </ActionChoices>
            </DockMenu>
          </div>
        </div>

        <ToolButton
          aria-label="箭头"
          hint="箭头"
          aria-pressed={tool === "arrow"}
          onClick={() => {
            onToolChange(tool === "arrow" ? "pointer" : "arrow");
          }}
          className="review-tool-icon-btn"
        >
          <IconArrowUpRight className="size-4" />
        </ToolButton>

        <ToolButton
          aria-label="画笔"
          hint="画笔"
          aria-pressed={tool === "freehand"}
          onClick={() => {
            onToolChange(tool === "freehand" ? "pointer" : "freehand");
          }}
          className="review-tool-icon-btn"
        >
          <IconPen className="size-4" />
        </ToolButton>

        <ToolButton
          aria-label="图钉"
          hint="图钉"
          aria-pressed={tool === "pin"}
          onClick={() => {
            onToolChange(tool === "pin" ? "pointer" : "pin");
          }}
          className="review-tool-icon-btn"
        >
          <IconPin className="size-4" />
        </ToolButton>

        <ReviewColorPicker color={color} onChange={onColorChange} />
      </div>

      <span className="dock-divider" aria-hidden="true" />

      {/* 编辑历史组：撤销 + 重做 */}
      <div className="dock-group">
        <ToolButton
          disabled={!canUndo}
          onClick={onUndo}
          hint={canUndo ? "撤销" : undefined}
          aria-label="撤销"
          className="review-tool-icon-btn"
        >
          <IconUndo className="size-4" />
        </ToolButton>
        <ToolButton
          disabled={!canRedo}
          onClick={onRedo}
          hint={canRedo ? "重做" : undefined}
          aria-label="重做"
          className="review-tool-icon-btn"
        >
          <IconRedo className="size-4" />
        </ToolButton>
      </div>

      <span className="dock-divider" aria-hidden="true" />

      {/* 章节批注、更多操作与退出审阅 */}
      <div className="dock-group">
        <ToolButton
          aria-label="章节 / 整篇"
          hint="章节 / 整篇"
          onClick={onAddSectionComment}
          className="review-tool-icon-btn"
        >
          <IconBookmark className="size-4" />
        </ToolButton>
        <div className="dock-anchor">
          <DockMenu
            label="更多标注操作"
            align="end"
            open={openMenu === "more"}
            onOpenChange={(open) =>
              setOpenMenu((current) =>
                open ? "more" : current === "more" ? null : current,
              )
            }
            trigger={
              <ToolButton
                aria-label="更多标注操作"
                hint={
                  openMenu === "more"
                    ? undefined
                    : showMarks
                      ? "更多操作"
                      : "标注已隐藏"
                }
                className="review-tool-icon-btn"
              >
                {showMarks ? (
                  <IconMoreHorizontal className="size-4" />
                ) : (
                  <IconEyeOff className="size-4" />
                )}
              </ToolButton>
            }
          >
            <ActionItem className="dock-menu-item" onClick={onToggleShowMarks}>
              {showMarks ? (
                <IconEyeOff className="dock-menu-icon" />
              ) : (
                <IconEye className="dock-menu-icon" />
              )}
              <span className="dock-menu-label">
                {showMarks ? "隐藏页面标注" : "显示页面标注"}
              </span>
            </ActionItem>
            <ActionItem
              disabled={!hasDraft}
              data-tone="danger"
              className="dock-menu-item"
              onClick={onClearDraft}
            >
              <IconTrash className="dock-menu-icon" />
              <span className="dock-menu-label">清除当前标注</span>
            </ActionItem>
          </DockMenu>
        </div>
        <ToolButton
          className="review-tool-icon-btn"
          aria-label="退出审阅"
          hint="退出审阅"
          onClick={onExitReview}
        >
          <IconLogOut className="size-4" />
        </ToolButton>
      </div>
    </ToolBar>
  );
}
