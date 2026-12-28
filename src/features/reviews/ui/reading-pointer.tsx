"use client";

import { useEffect, useRef, type RefObject } from "react";

export type PointerMode = "laser" | "spotlight";
type Point = { x: number; y: number; time: number };
type Stroke = { points: Point[]; end?: number };

const INK_HOLD = 7350;
const INK_FADE = 650;
const TRAIL = 410;

// 工具切换只改变输入方式，已有笔迹保留到自身淡出。激光笔按住即写，松开继续指示。
export function ReadingPointer({
  mode,
  exit,
  undoRef,
  onUndoChange,
}: {
  mode: PointerMode;
  undoRef: RefObject<(() => boolean) | null>;
  onUndoChange: (available: boolean) => void;
  exit: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const ctx = node.getContext("2d")!;
    const scale = window.devicePixelRatio || 1;
    node.width = node.clientWidth * scale;
    node.height = node.clientHeight * scale;
    ctx.scale(scale, scale);
    ctx.strokeStyle = ctx.fillStyle = getComputedStyle(node).color;
    ctx.lineWidth = 3;
    ctx.lineCap = ctx.lineJoin = "round";

    const ink: Stroke[] = [];
    const trail: Point[] = [];
    let active: Stroke | undefined;
    let canUndo = false;
    function updateUndo() {
      const available = ink.length > 0;
      if (available !== canUndo) {
        canUndo = available;
        onUndoChange(available);
      }
    }
    // 撤销只操作本次讲解的可见笔迹，不触碰汇报批注或输入框的编辑历史。
    undoRef.current = () => {
      if (!ink.length) return false;
      ink.pop();
      active = undefined;
      trail.length = 0;
      updateUndo();
      invalidate();
      return true;
    };
    let frame = 0;
    let timeout = 0;

    function invalidate() {
      clearTimeout(timeout);
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function dot(point: Point, radius: number) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    function paint() {
      frame = 0;
      const now = performance.now();
      ctx.clearRect(0, 0, node.width, node.height);
      while (
        ink[0]?.end !== undefined &&
        now - ink[0].end >= INK_HOLD + INK_FADE
      )
        ink.shift();
      updateUndo();
      while (trail.length && now - trail[0]!.time >= TRAIL) trail.shift();
      for (const { points, end } of ink) {
        ctx.globalAlpha =
          end === undefined
            ? 1
            : Math.min(1, (end + INK_HOLD + INK_FADE - now) / INK_FADE);
        if (points.length === 1) dot(points[0]!, 1.5);
        else {
          ctx.beginPath();
          for (const p of points) ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
      }
      trail.forEach((pt, i) => {
        const prev = trail[i - 1];
        ctx.globalAlpha = 1 - (now - pt.time) / TRAIL;
        if (prev && pt.time - prev.time < 90) {
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
        }
        if (i === trail.length - 1) dot(pt, 5);
      });
      // 静止笔迹等待淡出即可，无须持续重绘。
      const delay =
        ink[0]?.end === undefined ? Infinity : ink[0].end + INK_HOLD - now;
      if (trail.length || delay <= 0) invalidate();
      else if (Number.isFinite(delay))
        timeout = window.setTimeout(invalidate, delay);
    }
    function track(e: PointerEvent) {
      if (!e.isPrimary) return;
      if (e.type === "pointerdown") {
        if (e.button !== 0) return;
        node.setPointerCapture(e.pointerId);
        active = { points: [] };
        ink.push(active);
      }
      const point = { x: e.clientX, y: e.clientY, time: performance.now() };
      if (active) {
        if (e.shiftKey && active.points.length > 1) active.points.length = 1;
        active.points.push(point);
      }
      trail.push(point);
      invalidate();
    }
    function finish() {
      if (!active) return;
      active.end = performance.now();
      active = undefined;
      invalidate();
    }
    node.addEventListener("pointerdown", track);
    node.addEventListener("pointermove", track);
    node.addEventListener("lostpointercapture", finish);
    window.addEventListener("resize", exit);
    return () => {
      undoRef.current = null;
      onUndoChange(false);
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      node.removeEventListener("pointerdown", track);
      node.removeEventListener("pointermove", track);
      node.removeEventListener("lostpointercapture", finish);
      window.removeEventListener("resize", exit);
    };
  }, [exit, undoRef, onUndoChange]);
  return (
    <canvas
      className="reading-pointer"
      ref={canvas}
      data-mode={mode}
      aria-hidden="true"
      onWheel={exit}
    />
  );
}
