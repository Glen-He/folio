"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

type Rect = { left: number; top: number; right: number; bottom: number };
const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(x, hi));
function hit(area: Rect | null, x: number, y: number) {
  if (
    !area ||
    x < area.left - 6 ||
    y < area.top - 6 ||
    x > area.right + 6 ||
    y > area.bottom + 6
  )
    return "draw";
  const v = y <= area.top + 6 ? "n" : y >= area.bottom - 6 ? "s" : "";
  const h = x <= area.left + 6 ? "w" : x >= area.right - 6 ? "e" : "";
  return v + h || "move";
}
export function ReadingSpotlight({ exit }: { exit: () => void }) {
  const [area, setArea] = useState<Rect | null>(null);
  const drag = useRef<{
    rect: Rect | null;
    mode: string;
    x: number;
    y: number;
  } | null>(null);
  useEffect(() => {
    window.addEventListener("resize", exit);
    return () => window.removeEventListener("resize", exit);
  }, [exit]);
  function move(e: PointerEvent<HTMLDivElement>) {
    const x = clamp(e.clientX, 0, innerWidth),
      y = clamp(e.clientY, 0, innerHeight);
    const start = drag.current;
    if (!start) {
      const mode = hit(area, x, y);
      e.currentTarget.style.cursor =
        mode === "draw"
          ? "crosshair"
          : mode === "move"
            ? mode
            : mode + "-resize";
      return;
    }
    const { mode, rect } = start;
    if (!rect || mode === "draw") {
      setArea({
        left: Math.min(x, start.x),
        top: Math.min(y, start.y),
        right: Math.max(x, start.x),
        bottom: Math.max(y, start.y),
      });
      return;
    }
    const dx = x - start.x,
      dy = y - start.y;
    if (mode === "move") {
      const mx = clamp(dx, -rect.left, innerWidth - rect.right),
        my = clamp(dy, -rect.top, innerHeight - rect.bottom);
      setArea({
        left: rect.left + mx,
        right: rect.right + mx,
        top: rect.top + my,
        bottom: rect.bottom + my,
      });
      return;
    }
    setArea({
      left: mode.includes("w")
        ? clamp(rect.left + dx, 0, rect.right - 8)
        : rect.left,
      right: mode.includes("e")
        ? clamp(rect.right + dx, rect.left + 8, innerWidth)
        : rect.right,
      top: mode.includes("n")
        ? clamp(rect.top + dy, 0, rect.bottom - 8)
        : rect.top,
      bottom: mode.includes("s")
        ? clamp(rect.bottom + dy, rect.top + 8, innerHeight)
        : rect.bottom,
    });
  }
  return (
    <div
      className="reading-pointer"
      aria-hidden="true"
      onWheel={exit}
      onDoubleClick={exit}
      onPointerCancel={exit}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          rect: area,
          mode: hit(area, e.clientX, e.clientY),
          x: e.clientX,
          y: e.clientY,
        };
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        const start = drag.current;
        if (!start || !e.isPrimary) return;
        if (
          start.mode === "draw" &&
          (Math.abs(e.clientX - start.x) < 8 ||
            Math.abs(e.clientY - start.y) < 8)
        )
          exit();
        else move(e);
        drag.current = null;
      }}
    >
      {area && (
        <div
          className="reading-spotlight"
          style={{
            left: area.left,
            top: area.top,
            width: area.right - area.left,
            height: area.bottom - area.top,
          }}
        />
      )}
    </div>
  );
}
