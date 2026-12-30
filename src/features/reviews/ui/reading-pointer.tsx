"use client";

import { useEffect, useRef, type RefObject } from "react";

export type PresentTool = "browse" | "laser" | "pen";

export const PRESENT_PEN_COLORS = [
  { id: "red", label: "红色画笔", value: "#ff3b30" },
  { id: "blue", label: "蓝色画笔", value: "#0071e3" },
  { id: "amber", label: "琥珀色画笔", value: "#ff9500" },
] as const;

type Point = { x: number; y: number; time: number };
type Stroke = {
  kind: "laser" | "pen";
  color: string;
  points: Point[];
  end?: number;
};

const LASER_COLOR = "#ff3b30";
const LASER_HOLD = 4500;
const LASER_FADE = 650;
const TRAIL_MS = 420;

/**
 * 演讲与阅读叠加画布（正交于聚焦层）：
 * - browse：完全穿透底层交互，保留常驻画笔与渐隐激光笔迹；按住 Option/Alt 可临时发光指示。
 * - laser：Keynote 式双层柔光红点 + 拖尾；按住左键瞬态圈画（Shift 直线），滚轮转发正文不强退。
 * - pen：常驻抗锯齿画笔（锚定文档坐标，随正文同步滚动），支持撤销与一键清屏。
 */
export function ReadingPointer({
  tool,
  quickLaser,
  penColor,
  echoPoint,
  scroll,
  undoRef,
  clearRef,
  onInkChange,
  onWheelForward,
}: {
  tool: PresentTool;
  quickLaser: boolean;
  penColor: string;
  echoPoint: { x: number; y: number } | null;
  scroll: { x: number; y: number };
  undoRef: RefObject<(() => boolean) | null>;
  clearRef: RefObject<(() => void) | null>;
  onInkChange: (available: boolean) => void;
  onWheelForward: (dx: number, dy: number, shiftKey: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({
    tool,
    quickLaser,
    penColor,
    scroll,
    onInkChange,
    onWheelForward,
  });
  useEffect(() => {
    stateRef.current = {
      tool,
      quickLaser,
      penColor,
      scroll,
      onInkChange,
      onWheelForward,
    };
  }, [tool, quickLaser, penColor, scroll, onInkChange, onWheelForward]);

  const invalidateRef = useRef<(() => void) | null>(null);
  const trailRef = useRef<Point[]>([]);
  const lastLaserRef = useRef<Point | null>(null);

  // 滚动或工具/临时激光切换时触发重绘，使文档锚定的笔迹和发光点实时对齐。
  useEffect(() => {
    if (tool !== "laser" && !quickLaser) {
      lastLaserRef.current = null;
    }
    invalidateRef.current?.();
  }, [scroll.x, scroll.y, tool, quickLaser]);

  // 浏览态按住 Option 临时激光时，接收 iframe 回传的鼠标坐标。
  useEffect(() => {
    if (!quickLaser || !echoPoint) return;
    const pt = { x: echoPoint.x, y: echoPoint.y, time: performance.now() };
    lastLaserRef.current = pt;
    trailRef.current.push(pt);
    invalidateRef.current?.();
  }, [quickLaser, echoPoint]);

  useEffect(() => {
    const node = canvasRef.current!;
    const ctx = node.getContext("2d")!;
    let width = 0;
    let height = 0;

    function resize() {
      const scale = window.devicePixelRatio || 1;
      width = node.clientWidth;
      height = node.clientHeight;
      node.width = Math.max(1, Math.round(width * scale));
      node.height = Math.max(1, Math.round(height * scale));
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    resize();

    const strokes: Stroke[] = [];
    let active: Stroke | undefined;
    let hasInk = false;
    let frame = 0;
    let timeout = 0;

    function syncInk() {
      const next = strokes.length > 0;
      if (next !== hasInk) {
        hasInk = next;
        stateRef.current.onInkChange(next);
      }
    }

    function invalidate() {
      window.clearTimeout(timeout);
      if (!frame) frame = requestAnimationFrame(paint);
    }
    invalidateRef.current = invalidate;

    undoRef.current = () => {
      if (!strokes.length) return false;
      strokes.pop();
      active = undefined;
      trailRef.current.length = 0;
      syncInk();
      invalidate();
      return true;
    };

    clearRef.current = () => {
      if (!strokes.length && !trailRef.current.length) return;
      strokes.length = 0;
      active = undefined;
      trailRef.current.length = 0;
      syncInk();
      invalidate();
    };

    function drawLaserBead(x: number, y: number, alpha: number) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const halo = ctx.createRadialGradient(x, y, 2, x, y, 18);
      halo.addColorStop(0, "rgba(255, 59, 48, 0.42)");
      halo.addColorStop(0.55, "rgba(255, 59, 48, 0.14)");
      halo.addColorStop(1, "rgba(255, 59, 48, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = LASER_COLOR;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawStroke(stroke: Stroke, sx: number, sy: number, alpha: number) {
      const pts = stroke.points;
      if (!pts.length) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.kind === "laser" ? 3.2 : 3.5;
      if (stroke.kind === "laser") {
        ctx.shadowColor = "rgba(255, 59, 48, 0.55)";
        ctx.shadowBlur = 8;
      }
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0]!.x - sx, pts[0]!.y - sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0]!.x - sx, pts[0]!.y - sy);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i]!.x - sx, pts[i]!.y - sy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    function paint() {
      frame = 0;
      const now = performance.now();
      const { scroll: sc, tool: curTool, quickLaser: ql } = stateRef.current;
      ctx.clearRect(0, 0, width, height);

      // 清理已完全淡出的激光笔迹，保留常驻画笔。
      for (let i = strokes.length - 1; i >= 0; i--) {
        const s = strokes[i]!;
        if (
          s.kind === "laser" &&
          s.end !== undefined &&
          now - s.end >= LASER_HOLD + LASER_FADE
        ) {
          strokes.splice(i, 1);
        }
      }
      syncInk();

      const trail = trailRef.current;
      while (trail.length && now - trail[0]!.time >= TRAIL_MS) trail.shift();

      let earliestDelay = Infinity;
      for (const s of strokes) {
        if (s.kind === "pen") {
          drawStroke(s, sc.x, sc.y, 1);
        } else {
          const alpha =
            s.end === undefined
              ? 1
              : Math.min(1, (s.end + LASER_HOLD + LASER_FADE - now) / LASER_FADE);
          drawStroke(s, sc.x, sc.y, alpha);
          if (s.end !== undefined) {
            earliestDelay = Math.min(earliestDelay, s.end + LASER_HOLD - now);
          }
        }
      }

      // 激光余晖拖尾与双层发光红点
      if (trail.length) {
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1]!;
          const pt = trail[i]!;
          if (pt.time - prev.time >= 95) continue;
          const progress = 1 - (now - pt.time) / TRAIL_MS;
          if (progress <= 0) continue;
          ctx.save();
          ctx.globalAlpha = progress * 0.72;
          ctx.strokeStyle = LASER_COLOR;
          ctx.lineWidth = 1.2 + progress * 2.6;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      const tip =
        trail[trail.length - 1] ??
        ((curTool === "laser" || ql) ? lastLaserRef.current : null);
      if (tip && (curTool === "laser" || ql || trail.length > 0)) {
        const beadAlpha =
          curTool === "laser" || ql
            ? 1
            : Math.max(0, 1 - (now - tip.time) / TRAIL_MS);
        if (beadAlpha > 0.02) drawLaserBead(tip.x, tip.y, beadAlpha);
      }

      if (trail.length || earliestDelay <= 0) {
        invalidate();
      } else if (Number.isFinite(earliestDelay)) {
        timeout = window.setTimeout(invalidate, Math.max(16, earliestDelay));
      }
    }

    function track(e: PointerEvent) {
      if (!e.isPrimary) return;
      const { tool: curTool, penColor: color, scroll: sc } = stateRef.current;
      if (curTool === "browse") return;
      const now = performance.now();
      const docPt = { x: e.clientX + sc.x, y: e.clientY + sc.y, time: now };
      const viewPt = { x: e.clientX, y: e.clientY, time: now };

      if (e.type === "pointerdown") {
        if (e.button !== 0) return;
        node.setPointerCapture(e.pointerId);
        active = {
          kind: curTool === "pen" ? "pen" : "laser",
          color: curTool === "pen" ? color : LASER_COLOR,
          points: [docPt],
        };
        strokes.push(active);
        syncInk();
      } else if (active) {
        if (e.shiftKey && active.points.length > 1) active.points.length = 1;
        active.points.push(docPt);
      }

      if (curTool === "laser") {
        lastLaserRef.current = viewPt;
        trailRef.current.push(viewPt);
      }
      invalidate();
    }

    function finish() {
      if (!active) return;
      if (active.kind === "laser") active.end = performance.now();
      active = undefined;
      invalidate();
    }

    function leave() {
      if (!active) {
        lastLaserRef.current = null;
        invalidate();
      }
    }

    function onResize() {
      resize();
      invalidate();
    }

    node.addEventListener("pointerdown", track);
    node.addEventListener("pointermove", track);
    node.addEventListener("pointerleave", leave);
    node.addEventListener("lostpointercapture", finish);
    window.addEventListener("resize", onResize);

    return () => {
      invalidateRef.current = null;
      undoRef.current = null;
      clearRef.current = null;
      stateRef.current.onInkChange(false);
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      node.removeEventListener("pointerdown", track);
      node.removeEventListener("pointermove", track);
      node.removeEventListener("pointerleave", leave);
      node.removeEventListener("lostpointercapture", finish);
      window.removeEventListener("resize", onResize);
    };
  }, [undoRef, clearRef]);

  const interactive = tool === "laser" || tool === "pen";

  return (
    <canvas
      className="reading-pointer"
      ref={canvasRef}
      data-mode={interactive ? tool : "passive"}
      aria-hidden="true"
      onWheel={(e) => {
        if (!interactive) return;
        e.preventDefault();
        stateRef.current.onWheelForward(e.deltaX, e.deltaY, e.shiftKey);
      }}
    />
  );
}
