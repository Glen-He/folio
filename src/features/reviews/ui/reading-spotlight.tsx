"use client";

import { HintButton } from "@/shared/ui/hint-button";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useSpotlightPosition } from "./use-spotlight-position";
import { IconClose, IconRefresh } from "@/shared/ui/icons";
import type { PresentationRect } from "@/features/report-protocol/report-review-protocol";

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
  docArea,
  interactiveGrips,
  followPoint,
  followRadius,
  scroll,
  probeRect,
  onAreaChange,
  onStartPick,
  onExit,
  onProbe,
}: {
  mode: SpotlightMode;
  docArea: PresentationRect | null;
  interactiveGrips: boolean;
  followPoint: { x: number; y: number } | null;
  followRadius: number;
  scroll: { x: number; y: number };
  probeRect: PresentationRect | null;
  onAreaChange: (area: PresentationRect) => void;
  onStartPick: () => void;
  onExit: () => void;
  onProbe: (x: number, y: number, commit: boolean) => void;
}) {
  const [draftRect, setDraftRect] = useState<PresentationRect | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    edge?: ResizeEdge;
    base?: PresentationRect;
  } | null>(null);
  const probeRaf = useRef(0);
  const frame = useRef<HTMLDivElement>(null);
  const actions = useSpotlightPosition(frame, mode === "area" && !!docArea);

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
  if (!docArea) {
    const preview = probeRect && {
      left: probeRect.left - scroll.x,
      top: probeRect.top - scroll.y,
      right: probeRect.right - scroll.x,
      bottom: probeRect.bottom - scroll.y,
    };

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
        probeRaf.current = requestAnimationFrame(() => onProbe(x, y, false));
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
        onAreaChange({
          left: left + scroll.x,
          top: top + scroll.y,
          right: right + scroll.x,
          bottom: bottom + scroll.y,
        });
        return;
      }

      setDraftRect(null);
      // 触屏没有悬停，快速点击也可能先于预览返回。以抬手位置实际命中的模块为准。
      cancelAnimationFrame(probeRaf.current);
      onProbe(x, y, true);
    }

    return (
      <div
        className="reading-spotlight-layer reading-spotlight-picker"
        aria-hidden="true"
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
      onAreaChange({
        left: b.left + dx,
        right: b.right + dx,
        top: b.top + dy,
        bottom: b.bottom + dy,
      });
      return;
    }
    const edge = drag.edge;
    onAreaChange({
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

  const edges: ResizeEdge[] = ["n", "s", "w", "e", "nw", "ne", "sw", "se", "move"];

  return (
    <>
      <div className="reading-spotlight-layer" aria-hidden="true">
        <div
          ref={frame}
          className="reading-spotlight"
          style={{
            left: viewLeft,
            top: viewTop,
            width: viewWidth,
            height: viewHeight,
          }}
        >
          {interactiveGrips && edges.map((edge) => (
            <div
              key={edge}
              className={`spotlight-grip spotlight-grip-${edge}`}
              onPointerDown={(e) => startEdgeDrag(edge, e)}
              onPointerMove={moveEdgeDrag}
              onPointerUp={endEdgeDrag}
              onPointerCancel={endEdgeDrag}
            />
          ))}
        </div>
      </div>
      <div ref={actions} className="spotlight-frame-actions" role="group" aria-label="聚焦操作">
        <HintButton
          aria-label="重新框选聚焦区域"
          hint="重选区域"
          onClick={onStartPick}
        >
          <IconRefresh className="size-3.5" />
        </HintButton>
        <HintButton
          aria-label="关闭聚焦"
          hint="关闭聚焦"
          onClick={onExit}
        >
          <IconClose className="size-3.5" />
        </HintButton>
      </div>
    </>
  );
}
