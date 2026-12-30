"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { IconClose, IconRefresh } from "@/shared/ui/icons";
import type { PresentationRect } from "@/features/reports/viewer/report-review-protocol";

export type SpotlightMode = "area" | "follow";

const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(x, hi));

type ResizeEdge = "n" | "s" | "w" | "e" | "nw" | "ne" | "sw" | "se" | "move";

/**
 * 正交视觉聚焦层（不与激光笔、画笔或底层 3D/图表交互互斥）：
 * - area 选区态：悬停自动吸附汇报内的图表/表格/3D/卡片，单击即锁定；也支持手拖任意矩形。
 * - area 锁定态：暗色遮罩与亮区内部完全穿透，支持叠加激光笔/画笔并直接交互正文；四周保留轻巧缩放边与重选入口。
 * - follow 随动聚光灯：全屏穿透，柔和圆形光束平滑跟随鼠标，支持 Shift+滚轮或 [/] 实时调光圈大小。
 */
export function ReadingSpotlight({
  mode,
  picking,
  interactiveGrips,
  followPoint,
  followRadius,
  scroll,
  probeRect,
  probeScroll,
  onLock,
  onStartPick,
  onExit,
  onProbe,
  onWheelForward,
}: {
  mode: SpotlightMode;
  picking: boolean;
  interactiveGrips: boolean;
  followPoint: { x: number; y: number } | null;
  followRadius: number;
  scroll: { x: number; y: number };
  probeRect: PresentationRect | null;
  probeScroll: { x: number; y: number };
  onLock: () => void;
  onStartPick: () => void;
  onExit: () => void;
  onProbe: (x: number, y: number) => void;
  onWheelForward: (dx: number, dy: number, shiftKey: boolean) => void;
}) {
  // 锁定区域按文档坐标保存，滚动正文时聚焦框与对应图表/表格同步移动不错位。
  const [docArea, setDocArea] = useState<PresentationRect | null>(null);
  const [draftRect, setDraftRect] = useState<PresentationRect | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    edge?: ResizeEdge;
    base?: PresentationRect;
  } | null>(null);
  const probeRaf = useRef(0);

  useEffect(() => {
    return () => cancelAnimationFrame(probeRaf.current);
  }, []);

  if (mode === "follow") {
    const cx = followPoint?.x ?? Math.round(window.innerWidth / 2);
    const cy = followPoint?.y ?? Math.round(window.innerHeight / 2);
    const inner = Math.round(followRadius * 0.72);
    return (
      <div
        className="reading-spotlight-layer reading-spotlight-follow"
        aria-hidden="true"
        style={{
          background: `radial-gradient(circle ${followRadius}px at ${cx}px ${cy}px, transparent 0px, transparent ${inner}px, var(--reading-scrim) ${followRadius}px)`,
        }}
      />
    );
  }

  // 区域选区态：单击吸附模块或拖拽自定义矩形
  if (picking || !docArea) {
    const preview = draftRect ?? probeRect;

    function handlePickDown(e: PointerEvent<HTMLDivElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { startX: e.clientX, startY: e.clientY };
    }

    function handlePickMove(e: PointerEvent<HTMLDivElement>) {
      const drag = dragRef.current;
      const x = clamp(e.clientX, 0, window.innerWidth);
      const y = clamp(e.clientY, 0, window.innerHeight);
      if (!drag) {
        cancelAnimationFrame(probeRaf.current);
        probeRaf.current = requestAnimationFrame(() => onProbe(x, y));
        return;
      }
      if (
        Math.abs(x - drag.startX) >= 8 ||
        Math.abs(y - drag.startY) >= 8
      ) {
        setDraftRect({
          left: Math.min(x, drag.startX),
          top: Math.min(y, drag.startY),
          right: Math.max(x, drag.startX),
          bottom: Math.max(y, drag.startY),
        });
      }
    }

    function handlePickUp(e: PointerEvent<HTMLDivElement>) {
      const drag = dragRef.current;
      if (!drag || !e.isPrimary) return;
      dragRef.current = null;
      const x = clamp(e.clientX, 0, window.innerWidth);
      const y = clamp(e.clientY, 0, window.innerHeight);
      const dragged =
        Math.abs(x - drag.startX) >= 8 && Math.abs(y - drag.startY) >= 8;

      if (dragged) {
        const left = Math.min(x, drag.startX);
        const top = Math.min(y, drag.startY);
        const right = Math.max(x, drag.startX);
        const bottom = Math.max(y, drag.startY);
        setDraftRect(null);
        setDocArea({
          left: left + scroll.x,
          top: top + scroll.y,
          right: right + scroll.x,
          bottom: bottom + scroll.y,
        });
        onLock();
        return;
      }

      setDraftRect(null);
      if (probeRect) {
        setDocArea({
          left: probeRect.left + probeScroll.x,
          top: probeRect.top + probeScroll.y,
          right: probeRect.right + probeScroll.x,
          bottom: probeRect.bottom + probeScroll.y,
        });
        onLock();
      } else {
        onExit();
      }
    }

    return (
      <div
        className="reading-spotlight-layer reading-spotlight-picker"
        aria-hidden="true"
        onWheel={(e) => {
          e.preventDefault();
          onWheelForward(e.deltaX, e.deltaY, e.shiftKey);
        }}
        onPointerDown={handlePickDown}
        onPointerMove={handlePickMove}
        onPointerUp={handlePickUp}
        onPointerCancel={() => {
          dragRef.current = null;
          setDraftRect(null);
        }}
      >
        {draftRect ? (
          <div
            className="reading-spotlight"
            style={{
              left: draftRect.left,
              top: draftRect.top,
              width: draftRect.right - draftRect.left,
              height: draftRect.bottom - draftRect.top,
            }}
          />
        ) : (
          preview && (
            <div
              className="reading-spotlight-preview"
              style={{
                left: preview.left,
                top: preview.top,
                width: preview.right - preview.left,
                height: preview.bottom - preview.top,
              }}
            />
          )
        )}
        <div className="reading-spotlight-banner type-caption">
          点击高亮模块或拖动框选聚焦区域 · Esc 取消
        </div>
      </div>
    );
  }

  // 区域锁定态：遮罩与亮区内部完全穿透，仅边缘把手与操作胶囊响应指针。
  const viewLeft = docArea.left - scroll.x;
  const viewTop = docArea.top - scroll.y;
  const viewWidth = Math.max(24, docArea.right - docArea.left);
  const viewHeight = Math.max(24, docArea.bottom - docArea.top);

  function startEdgeDrag(edge: ResizeEdge, e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || !docArea) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      edge,
      base: docArea,
    };
  }

  function moveEdgeDrag(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || !drag.base || !drag.edge) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const b = drag.base;
    if (drag.edge === "move") {
      setDocArea({
        left: b.left + dx,
        right: b.right + dx,
        top: b.top + dy,
        bottom: b.bottom + dy,
      });
      return;
    }
    const edge = drag.edge;
    setDocArea({
      left: edge.includes("w") ? Math.min(b.right - 32, b.left + dx) : b.left,
      right: edge.includes("e") ? Math.max(b.left + 32, b.right + dx) : b.right,
      top: edge.includes("n") ? Math.min(b.bottom - 24, b.top + dy) : b.top,
      bottom: edge.includes("s")
        ? Math.max(b.top + 24, b.bottom + dy)
        : b.bottom,
    });
  }

  function endEdgeDrag() {
    dragRef.current = null;
  }

  const edges: ResizeEdge[] = ["n", "s", "w", "e", "nw", "ne", "sw", "se"];

  return (
    <div className="reading-spotlight-layer" aria-hidden="true">
      <div
        className="reading-spotlight"
        style={{
          left: viewLeft,
          top: viewTop,
          width: viewWidth,
          height: viewHeight,
        }}
      >
        {interactiveGrips && (
          <>
            {edges.map((edge) => (
              <div
                key={edge}
                className={`spotlight-grip spotlight-grip-${edge}`}
                onPointerDown={(e) => startEdgeDrag(edge, e)}
                onPointerMove={moveEdgeDrag}
                onPointerUp={endEdgeDrag}
                onPointerCancel={endEdgeDrag}
              />
            ))}
            <div className="spotlight-frame-actions">
              <button
                type="button"
                aria-label="重新框选聚焦区域"
                data-hint="重选区域"
                onClick={() => {
                  setDocArea(null);
                  onStartPick();
                }}
              >
                <IconRefresh className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="关闭聚焦"
                data-hint="关闭聚焦"
                onClick={onExit}
              >
                <IconClose className="size-3.5" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
