"use client";

import { ToolBar, ToolButton } from "@/shared/ui/tool-bar";
import { useEffect, useRef, useState } from "react";
import {
  IconBlackout,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconClose,
  IconEraser,
  IconLaserPointer,
  IconLogOut,
  IconMaximize,
  IconMinimize,
  IconMoreHorizontal,
  IconPen,
  IconPointer,
  IconRefresh,
  IconSpotlight,
  IconTarget,
  IconUndo,
} from "@/shared/ui/icons";
import {
  ActionChoice,
  ActionChoices,
  ActionItem,
} from "@/shared/ui/action-menu";
import { DockMenu } from "./dock-menu";
import { PRESENT_PEN_COLORS, type PresentTool } from "./reading-pointer";
import type { SpotlightMode } from "./reading-spotlight";

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type PresenterPopover = "pen" | "color" | "spotlight" | "more" | null;
type ActivePenKind = "laser" | "pen";

/**
 * 沉浸式演讲控场胶囊（与审阅工具栏共用 Figma / Apple Freeform 悬浮工具栏体系）：
 * - 主胶囊宽度与坐标全程恒定（0 px 跳动），纯白短阴影、无外描边；
 * - 折叠槽左侧主钮直接开关工具，右侧小箭头展开紧凑 28 px 菜单、选完自动收起；
 * - 计时器常驻工具栏右侧默认显示时间，末端采用与审阅栏一致的退出图标按钮。
 */
export function PresenterDock({
  tool,
  onToolChange,
  penColor,
  onPenColorChange,
  spotlightActive,
  spotlightMode,
  spotlightLocked,
  onToggleSpotlight,
  onSpotlightModeChange,
  onReselectSpotlight,
  hasInk,
  onUndoInk,
  onClearInk,
  pageCurrent,
  pageTotal,
  pageKind,
  onStep,
  contentsTrigger,
  contentsOpen,
  onToggleContents,
  blackout,
  onToggleBlackout,
  fullscreen,
  onToggleFullscreen,
  onExit,
}: {
  tool: PresentTool;
  onToolChange: (next: PresentTool) => void;
  penColor: string;
  onPenColorChange: (color: string) => void;
  spotlightActive: boolean;
  spotlightMode: SpotlightMode;
  spotlightLocked: boolean;
  onToggleSpotlight: () => void;
  onSpotlightModeChange: (mode: SpotlightMode) => void;
  onReselectSpotlight: () => void;
  hasInk: boolean;
  onUndoInk: () => void;
  onClearInk: () => void;
  pageCurrent: number;
  pageTotal: number;
  pageKind: "cards" | "marks";
  onStep: (delta: -1 | 1) => void;
  contentsTrigger: React.RefObject<HTMLButtonElement | null>;
  contentsOpen: boolean;
  onToggleContents: () => void;
  blackout: boolean;
  onToggleBlackout: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onExit: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef<number | null>(null);
  const accumulated = useRef(0);
  const [paused, setPaused] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [lastPenKind, setLastPenKind] = useState<ActivePenKind>("laser");
  const [openMenu, setOpenMenu] = useState<PresenterPopover>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const idleTimer = useRef(0);

  const activePenKind: ActivePenKind =
    tool === "laser" || tool === "pen" ? tool : lastPenKind;
  const visibleMenu: PresenterPopover =
    contentsOpen || blackout ? null : openMenu;

  // 用单调时钟累计演讲时间。刷新频率不影响计时，暂停保留不足一秒的部分。
  useEffect(() => {
    if (paused) return;
    startedAt.current = performance.now();
    function refresh() {
      if (startedAt.current !== null) {
        setElapsed(
          Math.floor(
            (accumulated.current + performance.now() - startedAt.current) /
              1000,
          ),
        );
      }
    }
    const id = window.setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [paused]);

  // 鼠标移离底部区域超过 3.5 秒时轻柔收低透明度，移近底部立刻唤醒。
  useEffect(() => {
    function wake(nearBottom = false) {
      setQuiet(false);
      window.clearTimeout(idleTimer.current);
      if (nearBottom || contentsOpen || blackout || visibleMenu) return;
      idleTimer.current = window.setTimeout(() => {
        const node = dockRef.current;
        if (node && (node.matches(":hover") || node.matches(":focus-within"))) {
          return;
        }
        setQuiet(true);
      }, 3500);
    }
    const onMove = (e: PointerEvent) => {
      if (e.clientY >= window.innerHeight - 104) wake(true);
    };
    const onKey = () => wake(false);
    wake(false);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("keydown", onKey, { passive: true });
    return () => {
      window.clearTimeout(idleTimer.current);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey);
    };
  }, [contentsOpen, blackout, visibleMenu, tool, spotlightActive]);

  const pad = (n: number) => String(n).padStart(2, "0");
  const penActive = tool === "laser" || tool === "pen";

  function changeMenu(menu: Exclude<PresenterPopover, null>, open: boolean) {
    if (open && contentsOpen) onToggleContents();
    setOpenMenu((current) => (open ? menu : current === menu ? null : current));
  }

  function pickPenTool(next: ActivePenKind) {
    setLastPenKind(next);
    onToolChange(next);
  }

  return (
    <>
      {blackout && (
        <div
          className="presenter-blackout"
          role="status"
          aria-live="polite"
          aria-label="黑屏暂停"
          onClick={onToggleBlackout}
        >
          <span className="presenter-blackout-hint type-caption">
            画面已暂停 · 点击任意处恢复
          </span>
        </div>
      )}

      <ToolBar
        ref={dockRef}
        className="presenter-dock"
        data-quiet={quiet || undefined}
        aria-label="演讲控场栏"
        onPointerEnter={() => setQuiet(false)}
      >
        {/* 左侧：逐卡 / 逐讲解标记推进（点页码展开目录） */}
        <div className="dock-group">
          <ToolButton
            className="review-tool-icon-btn"
            aria-label={pageKind === "marks" ? "上一个讲解标记" : "上一张卡片"}
            hint={pageTotal > 0 && pageCurrent > 0 ? "上一页" : undefined}
            disabled={pageTotal === 0 || pageCurrent <= 0}
            onClick={() => onStep(-1)}
          >
            <IconChevronLeft className="size-4" />
          </ToolButton>
          <ToolButton
            className="dock-counter type-control-sm tabular-nums"
            ref={contentsTrigger}
            aria-label="阅读目录"
            aria-expanded={contentsOpen}
            hint={contentsOpen ? undefined : "目录与讲解标记"}
            onClick={onToggleContents}
          >
            {pageTotal > 0
              ? `${pad(pageCurrent + 1)} / ${pad(pageTotal)}`
              : "—"}
          </ToolButton>
          <ToolButton
            className="review-tool-icon-btn"
            aria-label={pageKind === "marks" ? "下一个讲解标记" : "下一张卡片"}
            hint={
              pageTotal > 0 && pageCurrent < pageTotal - 1
                ? "下一页"
                : undefined
            }
            disabled={pageTotal === 0 || pageCurrent >= pageTotal - 1}
            onClick={() => onStep(1)}
          >
            <IconChevronRight className="size-4" />
          </ToolButton>
        </div>

        <span className="dock-divider" aria-hidden="true" />

        {/* 中段：指针 + 折叠演示笔 + 画笔色点 + 折叠聚焦 + 撤销 */}
        <div className="dock-group">
          <ToolButton
            className="review-tool-icon-btn"
            aria-label="选择"
            aria-pressed={tool === "browse"}
            hint="选择"
            onClick={() => {
              onToolChange("browse");
            }}
          >
            <IconPointer className="size-4" />
          </ToolButton>

          {/* 演示笔折叠槽：左主钮开关激光/画笔，右小箭头展开 28 px 菜单 */}
          <div className="dock-anchor">
            <div
              className="dock-split"
              data-active={penActive || undefined}
              data-open={visibleMenu === "pen" || undefined}
            >
              <ToolButton
                className="dock-split-main"
                aria-label={activePenKind === "pen" ? "画笔" : "激光笔"}
                aria-pressed={penActive}
                hint={
                  visibleMenu === "pen"
                    ? undefined
                    : activePenKind === "pen"
                      ? "画笔"
                      : "激光笔"
                }
                onClick={() => {
                  onToolChange(penActive ? "browse" : activePenKind);
                }}
              >
                {activePenKind === "pen" ? (
                  <IconPen className="size-4" />
                ) : (
                  <IconLaserPointer className="size-4" />
                )}
              </ToolButton>
              <DockMenu
                label="演示笔工具"
                open={visibleMenu === "pen"}
                onOpenChange={(open) => changeMenu("pen", open)}
                trigger={
                  <ToolButton
                    type="button"
                    className="dock-split-caret"
                    aria-label="切换演示笔"
                  >
                    <IconChevronDown className="size-3" />
                  </ToolButton>
                }
              >
                <ActionChoices value={tool}>
                  <ActionChoice
                    value="laser"
                    className="dock-menu-item"
                    onClick={() => pickPenTool("laser")}
                  >
                    <IconLaserPointer className="dock-menu-icon" />
                    <span className="dock-menu-label">激光笔</span>
                    <IconCheck
                      className={`dock-menu-check${tool === "laser" ? "" : " invisible"}`}
                    />
                  </ActionChoice>
                  <ActionChoice
                    value="pen"
                    className="dock-menu-item"
                    onClick={() => pickPenTool("pen")}
                  >
                    <IconPen className="dock-menu-icon" />
                    <span className="dock-menu-label">画笔</span>
                    <IconCheck
                      className={`dock-menu-check${tool === "pen" ? "" : " invisible"}`}
                    />
                  </ActionChoice>
                </ActionChoices>
                <div className="dock-menu-sep" role="separator" />
                <ActionItem
                  data-tone="danger"
                  disabled={!hasInk}
                  className="dock-menu-item"
                  onClick={onClearInk}
                >
                  <IconEraser className="dock-menu-icon" />
                  <span className="dock-menu-label">清空全部笔迹</span>
                </ActionItem>
              </DockMenu>
            </div>
          </div>

          {/* 当前画笔颜色圆点：点击向上弹出 3 色，选完即自动收起 */}
          <div className="dock-anchor">
            <DockMenu
              label="画笔颜色"
              palette
              open={visibleMenu === "color"}
              onOpenChange={(open) => changeMenu("color", open)}
              trigger={
                <ToolButton
                  className="dock-color-trigger"
                  aria-label="画笔颜色"
                  hint={visibleMenu === "color" ? undefined : "画笔颜色"}
                >
                  <span
                    className="dock-color-trigger-dot"
                    style={{ backgroundColor: penColor }}
                  />
                </ToolButton>
              }
            >
              <ActionChoices value={penColor}>
                {PRESENT_PEN_COLORS.map((c) => {
                  const selected = penColor === c.value;
                  return (
                    <ActionChoice
                      key={c.id}
                      value={c.value}
                      aria-label={c.label}
                      className="dock-color-swatch"
                      onClick={() => {
                        onPenColorChange(c.value);
                        pickPenTool("pen");
                      }}
                    >
                      <span style={{ backgroundColor: c.value }}>
                        {selected && <IconCheck className="size-3.5" />}
                      </span>
                    </ActionChoice>
                  );
                })}
              </ActionChoices>
            </DockMenu>
          </div>

          {/* 聚焦折叠槽：左主钮一键开启/关闭聚焦，右小箭头展开模式切换菜单 */}
          <div className="dock-anchor">
            <div
              className="dock-split"
              data-active={spotlightActive || undefined}
              data-open={visibleMenu === "spotlight" || undefined}
            >
              <ToolButton
                className="dock-split-main"
                aria-label="聚焦"
                aria-pressed={spotlightActive}
                hint={visibleMenu === "spotlight" ? undefined : "聚焦"}
                onClick={onToggleSpotlight}
              >
                {spotlightMode === "follow" ? (
                  <IconTarget className="size-4" />
                ) : (
                  <IconSpotlight className="size-4" />
                )}
              </ToolButton>
              <DockMenu
                label="聚焦模式"
                open={visibleMenu === "spotlight"}
                onOpenChange={(open) => changeMenu("spotlight", open)}
                trigger={
                  <ToolButton
                    type="button"
                    className="dock-split-caret"
                    aria-label="切换聚焦模式"
                  >
                    <IconChevronDown className="size-3" />
                  </ToolButton>
                }
              >
                <ActionChoices value={spotlightActive ? spotlightMode : null}>
                  <ActionChoice
                    value="area"
                    className="dock-menu-item"
                    onClick={() => {
                      onSpotlightModeChange("area");
                    }}
                  >
                    <IconSpotlight className="dock-menu-icon" />
                    <span className="dock-menu-label">区域框选</span>
                    <IconCheck
                      className={`dock-menu-check${spotlightActive && spotlightMode === "area" ? "" : " invisible"}`}
                    />
                  </ActionChoice>
                  <ActionChoice
                    value="follow"
                    className="dock-menu-item"
                    onClick={() => {
                      onSpotlightModeChange("follow");
                    }}
                  >
                    <IconTarget className="dock-menu-icon" />
                    <span className="dock-menu-label">随动聚光</span>
                    <IconCheck
                      className={`dock-menu-check${spotlightActive && spotlightMode === "follow" ? "" : " invisible"}`}
                    />
                  </ActionChoice>
                </ActionChoices>
                <ActionItem
                  disabled={
                    !spotlightActive ||
                    spotlightMode !== "area" ||
                    !spotlightLocked
                  }
                  className="dock-menu-item"
                  onClick={onReselectSpotlight}
                >
                  <IconRefresh className="dock-menu-icon" />
                  <span className="dock-menu-label">重新框选区域</span>
                </ActionItem>
                <div className="dock-menu-sep" role="separator" />
                <ActionItem
                  disabled={!spotlightActive}
                  className="dock-menu-item"
                  onClick={() => {
                    if (spotlightActive) onToggleSpotlight();
                  }}
                >
                  <IconClose className="dock-menu-icon" />
                  <span className="dock-menu-label">关闭聚焦</span>
                </ActionItem>
              </DockMenu>
            </div>
          </div>

          <ToolButton
            className="review-tool-icon-btn"
            aria-label="撤销上一笔"
            hint={hasInk ? "撤销上一笔" : undefined}
            disabled={!hasInk}
            onClick={onUndoInk}
          >
            <IconUndo className="size-4" />
          </ToolButton>
        </div>

        <span className="dock-divider" aria-hidden="true" />

        {/* 右侧：常驻计时器 + 更多控场 + 退出图标 */}
        <div className="dock-group">
          <ToolButton
            className="presenter-timer type-control-sm tabular-nums"
            aria-label={
              paused ? "继续计时（双击归零）" : "暂停计时（双击归零）"
            }
            hint={paused ? "单击继续 / 双击归零" : "单击暂停 / 双击归零"}
            data-paused={paused || undefined}
            onClick={() => {
              if (startedAt.current !== null) {
                accumulated.current += performance.now() - startedAt.current;
                startedAt.current = null;
                setElapsed(Math.floor(accumulated.current / 1000));
              }
              setPaused(!paused);
            }}
            onDoubleClick={(e) => {
              e.preventDefault();
              accumulated.current = 0;
              startedAt.current = performance.now();
              setElapsed(0);
              setPaused(false);
            }}
          >
            <IconClock className="size-3.5" />
            <span>{formatClock(elapsed)}</span>
          </ToolButton>

          <div className="dock-anchor">
            <DockMenu
              label="更多演讲操作"
              align="end"
              open={visibleMenu === "more"}
              onOpenChange={(open) => changeMenu("more", open)}
              trigger={
                <ToolButton
                  className="review-tool-icon-btn"
                  aria-label="更多演讲操作"
                  hint={visibleMenu === "more" ? undefined : "更多"}
                >
                  <IconMoreHorizontal className="size-4" />
                </ToolButton>
              }
            >
              <ActionItem className="dock-menu-item" onClick={onToggleBlackout}>
                <IconBlackout className="dock-menu-icon" />
                <span className="dock-menu-label">黑屏暂停</span>
              </ActionItem>
              <ActionItem
                className="dock-menu-item"
                onClick={onToggleFullscreen}
              >
                {fullscreen ? (
                  <IconMinimize className="dock-menu-icon" />
                ) : (
                  <IconMaximize className="dock-menu-icon" />
                )}
                <span className="dock-menu-label">
                  {fullscreen ? "退出全屏" : "全屏演示"}
                </span>
              </ActionItem>
            </DockMenu>
          </div>

          <ToolButton
            className="review-tool-icon-btn"
            aria-label="退出演讲模式"
            hint="退出演讲"
            onClick={onExit}
          >
            <IconLogOut className="size-4" />
          </ToolButton>
        </div>
      </ToolBar>
    </>
  );
}
