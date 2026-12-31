"use client";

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
  const penCaretRef = useRef<HTMLButtonElement>(null);
  const colorTriggerRef = useRef<HTMLButtonElement>(null);
  const spotlightCaretRef = useRef<HTMLButtonElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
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
        setElapsed(Math.floor((accumulated.current + performance.now() - startedAt.current) / 1000));
      }
    }
    const id = window.setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [paused]);

  // 颜色色板外部点击与 Esc 收起
  useEffect(() => {
    if (visibleMenu !== "color") return;
    function onPointerDown(e: PointerEvent) {
      if (dockRef.current?.contains(e.target as Node)) return;
      setOpenMenu(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpenMenu(null);
      colorTriggerRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [visibleMenu]);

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

  function toggleMenu(next: Exclude<PresenterPopover, null>) {
    if (contentsOpen) onToggleContents();
    setOpenMenu((current) => (current === next ? null : next));
  }

  function pickPenTool(next: ActivePenKind) {
    setLastPenKind(next);
    onToolChange(next);
    setOpenMenu(null);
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

      <div
        ref={dockRef}
        className="presenter-dock"
        data-quiet={quiet || undefined}
        role="toolbar"
        aria-label="演讲控场栏"
        onPointerEnter={() => setQuiet(false)}
      >
        {/* 左侧：逐卡 / 逐讲解标记推进（点页码展开目录） */}
        <div className="dock-group">
          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label={pageKind === "marks" ? "上一个讲解标记" : "上一张卡片"}
            data-hint={pageTotal > 0 && pageCurrent > 0 ? "上一页" : undefined}
            disabled={pageTotal === 0 || pageCurrent <= 0}
            onClick={() => {
              setOpenMenu(null);
              onStep(-1);
            }}
          >
            <IconChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            className="dock-counter type-control-sm tabular-nums"
            aria-label="阅读目录"
            aria-expanded={contentsOpen}
            data-hint={contentsOpen ? undefined : "目录与讲解标记"}
            onClick={() => {
              setOpenMenu(null);
              onToggleContents();
            }}
          >
            {pageTotal > 0
              ? `${pad(pageCurrent + 1)} / ${pad(pageTotal)}`
              : "—"}
          </button>
          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label={pageKind === "marks" ? "下一个讲解标记" : "下一张卡片"}
            data-hint={
              pageTotal > 0 && pageCurrent < pageTotal - 1 ? "下一页" : undefined
            }
            disabled={pageTotal === 0 || pageCurrent >= pageTotal - 1}
            onClick={() => {
              setOpenMenu(null);
              onStep(1);
            }}
          >
            <IconChevronRight className="size-4" />
          </button>
        </div>

        <span className="dock-divider" aria-hidden="true" />

        {/* 中段：指针 + 折叠演示笔 + 画笔色点 + 折叠聚焦 + 撤销 */}
        <div className="dock-group">
          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label="选择"
            aria-pressed={tool === "browse"}
            data-hint="选择"
            onClick={() => {
              setOpenMenu(null);
              onToolChange("browse");
            }}
          >
            <IconPointer className="size-4" />
          </button>

          {/* 演示笔折叠槽：左主钮开关激光/画笔，右小箭头展开 28 px 菜单 */}
          <div className="dock-anchor">
            {visibleMenu === "pen" && (
              <DockMenu
                label="演示笔工具"
                triggerRef={penCaretRef}
                onClose={() => setOpenMenu(null)}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={tool === "laser"}
                  className="dock-menu-item"
                  onClick={() => pickPenTool("laser")}
                >
                  <IconLaserPointer className="dock-menu-icon" />
                  <span className="dock-menu-label">激光笔</span>
                  <IconCheck
                    className={`dock-menu-check${tool === "laser" ? "" : " invisible"}`}
                  />
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={tool === "pen"}
                  className="dock-menu-item"
                  onClick={() => pickPenTool("pen")}
                >
                  <IconPen className="dock-menu-icon" />
                  <span className="dock-menu-label">画笔</span>
                  <IconCheck
                    className={`dock-menu-check${tool === "pen" ? "" : " invisible"}`}
                  />
                </button>
                <div className="dock-menu-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  data-tone="danger"
                  disabled={!hasInk}
                  className="dock-menu-item"
                  onClick={() => {
                    onClearInk();
                    setOpenMenu(null);
                  }}
                >
                  <IconEraser className="dock-menu-icon" />
                  <span className="dock-menu-label">清空全部笔迹</span>
                </button>
              </DockMenu>
            )}
            <div
              className="dock-split"
              data-active={penActive || undefined}
              data-open={visibleMenu === "pen" || undefined}
            >
              <button
                type="button"
                className="dock-split-main"
                aria-label={activePenKind === "pen" ? "画笔" : "激光笔"}
                aria-pressed={penActive}
                data-hint={
                  visibleMenu === "pen"
                    ? undefined
                    : activePenKind === "pen"
                      ? "画笔"
                      : "激光笔"
                }
                onClick={() => {
                  setOpenMenu(null);
                  onToolChange(penActive ? "browse" : activePenKind);
                }}
              >
                {activePenKind === "pen" ? (
                  <IconPen className="size-4" />
                ) : (
                  <IconLaserPointer className="size-4" />
                )}
              </button>
              <button
                ref={penCaretRef}
                type="button"
                className="dock-split-caret"
                aria-label="切换演示笔"
                aria-haspopup="menu"
                aria-expanded={visibleMenu === "pen"}
                onClick={() => toggleMenu("pen")}
              >
                <IconChevronDown className="size-3" />
              </button>
            </div>
          </div>

          {/* 当前画笔颜色圆点：点击向上弹出 3 色，选完即自动收起 */}
          <div className="dock-anchor">
            {visibleMenu === "color" && (
              <div
                className="dock-color-popover animate-fade-in"
                role="radiogroup"
                aria-label="画笔颜色"
              >
                {PRESENT_PEN_COLORS.map((c) => {
                  const selected = penColor === c.value;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={c.label}
                      className="dock-color-swatch"
                      onClick={() => {
                        onPenColorChange(c.value);
                        setLastPenKind("pen");
                        onToolChange("pen");
                        setOpenMenu(null);
                      }}
                    >
                      <span style={{ backgroundColor: c.value }}>
                        {selected && <IconCheck className="size-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <button
              ref={colorTriggerRef}
              type="button"
              className="dock-color-trigger"
              aria-label="画笔颜色"
              aria-haspopup="true"
              aria-expanded={visibleMenu === "color"}
              data-hint={visibleMenu === "color" ? undefined : "画笔颜色"}
              onClick={() => toggleMenu("color")}
            >
              <span
                className="dock-color-trigger-dot"
                style={{ backgroundColor: penColor }}
              />
            </button>
          </div>

          {/* 聚焦折叠槽：左主钮一键开启/关闭聚焦，右小箭头展开模式切换菜单 */}
          <div className="dock-anchor">
            {visibleMenu === "spotlight" && (
              <DockMenu
                label="聚焦模式"
                triggerRef={spotlightCaretRef}
                onClose={() => setOpenMenu(null)}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={spotlightActive && spotlightMode === "area"}
                  className="dock-menu-item"
                  onClick={() => {
                    onSpotlightModeChange("area");
                    setOpenMenu(null);
                  }}
                >
                  <IconSpotlight className="dock-menu-icon" />
                  <span className="dock-menu-label">区域框选</span>
                  <IconCheck
                    className={`dock-menu-check${spotlightActive && spotlightMode === "area" ? "" : " invisible"}`}
                  />
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={spotlightActive && spotlightMode === "follow"}
                  className="dock-menu-item"
                  onClick={() => {
                    onSpotlightModeChange("follow");
                    setOpenMenu(null);
                  }}
                >
                  <IconTarget className="dock-menu-icon" />
                  <span className="dock-menu-label">随动聚光</span>
                  <IconCheck
                    className={`dock-menu-check${spotlightActive && spotlightMode === "follow" ? "" : " invisible"}`}
                  />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={
                    !spotlightActive ||
                    spotlightMode !== "area" ||
                    !spotlightLocked
                  }
                  className="dock-menu-item"
                  onClick={() => {
                    onReselectSpotlight();
                    setOpenMenu(null);
                  }}
                >
                  <IconRefresh className="dock-menu-icon" />
                  <span className="dock-menu-label">重新框选区域</span>
                </button>
                <div className="dock-menu-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={!spotlightActive}
                  className="dock-menu-item"
                  onClick={() => {
                    if (spotlightActive) onToggleSpotlight();
                    setOpenMenu(null);
                  }}
                >
                  <IconClose className="dock-menu-icon" />
                  <span className="dock-menu-label">关闭聚焦</span>
                </button>
              </DockMenu>
            )}
            <div
              className="dock-split"
              data-active={spotlightActive || undefined}
              data-open={visibleMenu === "spotlight" || undefined}
            >
              <button
                type="button"
                className="dock-split-main"
                aria-label="聚焦"
                aria-pressed={spotlightActive}
                data-hint={visibleMenu === "spotlight" ? undefined : "聚焦"}
                onClick={() => {
                  setOpenMenu(null);
                  onToggleSpotlight();
                }}
              >
                {spotlightMode === "follow" ? (
                  <IconTarget className="size-4" />
                ) : (
                  <IconSpotlight className="size-4" />
                )}
              </button>
              <button
                ref={spotlightCaretRef}
                type="button"
                className="dock-split-caret"
                aria-label="切换聚焦模式"
                aria-haspopup="menu"
                aria-expanded={visibleMenu === "spotlight"}
                onClick={() => toggleMenu("spotlight")}
              >
                <IconChevronDown className="size-3" />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label="撤销上一笔"
            data-hint={hasInk ? "撤销上一笔" : undefined}
            disabled={!hasInk}
            onClick={() => {
              setOpenMenu(null);
              onUndoInk();
            }}
          >
            <IconUndo className="size-4" />
          </button>
        </div>

        <span className="dock-divider" aria-hidden="true" />

        {/* 右侧：常驻计时器 + 更多控场 + 退出图标 */}
        <div className="dock-group">
          <button
            type="button"
            className="presenter-timer type-control-sm tabular-nums"
            aria-label={
              paused ? "继续计时（双击归零）" : "暂停计时（双击归零）"
            }
            data-hint={paused ? "单击继续 / 双击归零" : "单击暂停 / 双击归零"}
            data-paused={paused || undefined}
            onClick={() => {
              setOpenMenu(null);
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
          </button>

          <div className="dock-anchor">
            {visibleMenu === "more" && (
              <DockMenu
                label="更多演讲操作"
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
                    onToggleBlackout();
                  }}
                >
                  <IconBlackout className="dock-menu-icon" />
                  <span className="dock-menu-label">黑屏暂停</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dock-menu-item"
                  onClick={() => {
                    setOpenMenu(null);
                    onToggleFullscreen();
                  }}
                >
                  {fullscreen ? (
                    <IconMinimize className="dock-menu-icon" />
                  ) : (
                    <IconMaximize className="dock-menu-icon" />
                  )}
                  <span className="dock-menu-label">
                    {fullscreen ? "退出全屏" : "全屏演示"}
                  </span>
                </button>
              </DockMenu>
            )}
            <button
              ref={moreTriggerRef}
              type="button"
              className="review-tool-icon-btn"
              aria-label="更多演讲操作"
              aria-haspopup="menu"
              aria-expanded={visibleMenu === "more"}
              data-hint={visibleMenu === "more" ? undefined : "更多"}
              onClick={() => toggleMenu("more")}
            >
              <IconMoreHorizontal className="size-4" />
            </button>
          </div>

          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label="退出演讲模式"
            data-hint="退出演讲"
            onClick={onExit}
          >
            <IconLogOut className="size-4" />
          </button>
        </div>
      </div>
    </>
  );
}
