import type {
  AnnotationShapePayload,
  PresentationRect as Bounds,
} from "@/features/report-protocol/report-review-protocol";
import { constrainDrawEnd } from "./geometry";
export type Rect = Bounds & { width: number; height: number };
type Shape = AnnotationShapePayload["shapes"][number];
export function clamp01(v: number) {
  if (!isFinite(v)) return 0;
  return Math.max(0, Math.min(1, Math.round(v * 1000000) / 1000000));
}

export function clampCoord(v: number) {
  if (!isFinite(v)) return 0;
  return Math.max(-2, Math.min(3, Math.round(v * 1000000) / 1000000));
}

export function applyShapeTransform(
  orig: Shape,
  mode: string,
  dxNorm: number,
  dyNorm: number,
  freeCanvas: boolean | undefined,
  rect: Rect,
  shiftKey: boolean,
) {
  const sh = structuredClone(orig);
  const clampFn = freeCanvas ? clampCoord : clamp01;
  const rw = rect && rect.width > 1 ? rect.width : 1;
  const rh = rect && rect.height > 1 ? rect.height : 1;
  if (sh.kind === "rect" || sh.kind === "ellipse") {
    if (mode === "move") {
      if (freeCanvas) {
        sh.x = clampCoord(sh.x + dxNorm);
        sh.y = clampCoord(sh.y + dyNorm);
      } else {
        sh.x = clamp01(Math.min(1 - sh.w, sh.x + dxNorm));
        sh.y = clamp01(Math.min(1 - sh.h, sh.y + dyNorm));
      }
    } else {
      let x1 = sh.x,
        y1 = sh.y,
        x2 = sh.x + sh.w,
        y2 = sh.y + sh.h;
      if (shiftKey) {
        // 按住 Shift 保持像素空间 1:1 正方形/正圆缩放
        const ax = mode === "nw" || mode === "sw" ? x2 : x1;
        const ay = mode === "nw" || mode === "ne" ? y2 : y1;
        const mx = (mode === "nw" || mode === "sw" ? x1 : x2) + dxNorm;
        const my = (mode === "nw" || mode === "ne" ? y1 : y2) + dyNorm;
        const sidePx = Math.max(Math.abs((mx - ax) * rw), Math.abs((my - ay) * rh));
        const nx = clampFn(ax + (mx - ax >= 0 ? sidePx / rw : -sidePx / rw));
        const ny = clampFn(ay + (my - ay >= 0 ? sidePx / rh : -sidePx / rh));
        if (mode === "nw" || mode === "sw") x1 = nx;
        else x2 = nx;
        if (mode === "nw" || mode === "ne") y1 = ny;
        else y2 = ny;
      } else {
        if (mode === "nw" || mode === "sw") x1 = clampFn(x1 + dxNorm);
        if (mode === "ne" || mode === "se") x2 = clampFn(x2 + dxNorm);
        if (mode === "nw" || mode === "ne") y1 = clampFn(y1 + dyNorm);
        if (mode === "sw" || mode === "se") y2 = clampFn(y2 + dyNorm);
      }
      const lx = Math.min(x1, x2),
        rx = Math.max(x1, x2);
      const ty = Math.min(y1, y2),
        by = Math.max(y1, y2);
      sh.x = lx;
      sh.y = ty;
      sh.w = Math.max(0.0005, Math.round((rx - lx) * 1000000) / 1000000);
      sh.h = Math.max(0.0005, Math.round((by - ty) * 1000000) / 1000000);
    }
    return sh;
  }
  if (sh.kind === "arrow") {
    if (mode === "move") {
      if (freeCanvas) {
        sh.x1 = clampCoord(sh.x1 + dxNorm);
        sh.y1 = clampCoord(sh.y1 + dyNorm);
        sh.x2 = clampCoord(sh.x2 + dxNorm);
        sh.y2 = clampCoord(sh.y2 + dyNorm);
      } else {
        const minX = Math.min(sh.x1, sh.x2),
          maxX = Math.max(sh.x1, sh.x2);
        const minY = Math.min(sh.y1, sh.y2),
          maxY = Math.max(sh.y1, sh.y2);
        const adx = Math.max(-minX, Math.min(1 - maxX, dxNorm));
        const ady = Math.max(-minY, Math.min(1 - maxY, dyNorm));
        sh.x1 = clamp01(sh.x1 + adx);
        sh.y1 = clamp01(sh.y1 + ady);
        sh.x2 = clamp01(sh.x2 + adx);
        sh.y2 = clamp01(sh.y2 + ady);
      }
    } else if (mode === "start" || mode === "end") {
      const anchorX = mode === "start" ? sh.x2 : sh.x1;
      const anchorY = mode === "start" ? sh.y2 : sh.y1;
      let rawX = (mode === "start" ? sh.x1 : sh.x2) + dxNorm;
      let rawY = (mode === "start" ? sh.y1 : sh.y2) + dyNorm;
      if (shiftKey) {
        const snapped = constrainDrawEnd(
          "arrow",
          anchorX * rw,
          anchorY * rh,
          rawX * rw,
          rawY * rh,
          true,
        );
        rawX = snapped.x / rw;
        rawY = snapped.y / rh;
      }
      if (mode === "start") {
        sh.x1 = clampFn(rawX);
        sh.y1 = clampFn(rawY);
      } else {
        sh.x2 = clampFn(rawX);
        sh.y2 = clampFn(rawY);
      }
    }
    return sh;
  }
  if (sh.kind === "pin") {
    sh.x = clampFn(sh.x + dxNorm);
    sh.y = clampFn(sh.y + dyNorm);
    return sh;
  }
  if (sh.kind === "freehand" && sh.points && sh.points.length) {
    if (freeCanvas) {
      sh.points = sh.points.map(function (pt) {
        return [clampCoord(pt[0] + dxNorm), clampCoord(pt[1] + dyNorm)];
      });
    } else {
      let fMinX = 1,
        fMaxX = 0,
        fMinY = 1,
        fMaxY = 0;
      for (let i = 0; i < sh.points.length; i++) {
        if (sh.points[i][0] < fMinX) fMinX = sh.points[i][0];
        if (sh.points[i][0] > fMaxX) fMaxX = sh.points[i][0];
        if (sh.points[i][1] < fMinY) fMinY = sh.points[i][1];
        if (sh.points[i][1] > fMaxY) fMaxY = sh.points[i][1];
      }
      const fdx = Math.max(-fMinX, Math.min(1 - fMaxX, dxNorm));
      const fdy = Math.max(-fMinY, Math.min(1 - fMaxY, dyNorm));
      sh.points = sh.points.map(function (pt) {
        return [clamp01(pt[0] + fdx), clamp01(pt[1] + fdy)];
      });
    }
    return sh;
  }
  return sh;
}

export function shapeDocBounds(shape: Shape, rect: Rect) {
  if (!shape) return null;
  if (shape.kind === "rect" || shape.kind === "ellipse") {
    const l = rect.left + shape.x * rect.width;
    const t = rect.top + shape.y * rect.height;
    return {
      left: l,
      top: t,
      right: l + Math.max(12, shape.w * rect.width),
      bottom: t + Math.max(12, shape.h * rect.height),
    };
  }
  if (shape.kind === "arrow") {
    const x1 = rect.left + shape.x1 * rect.width,
      y1 = rect.top + shape.y1 * rect.height;
    const x2 = rect.left + shape.x2 * rect.width,
      y2 = rect.top + shape.y2 * rect.height;
    return {
      left: Math.min(x1, x2),
      top: Math.min(y1, y2),
      right: Math.max(x1, x2),
      bottom: Math.max(y1, y2),
    };
  }
  if (shape.kind === "pin") {
    const px = rect.left + shape.x * rect.width,
      py = rect.top + shape.y * rect.height;
    return { left: px - 14, top: py - 14, right: px + 14, bottom: py + 14 };
  }
  if (shape.kind === "freehand" && shape.points && shape.points.length) {
    let fl = Infinity,
      ft = Infinity,
      fr = -Infinity,
      fb = -Infinity;
    for (let i = 0; i < shape.points.length; i++) {
      const fx = rect.left + shape.points[i][0] * rect.width;
      const fy = rect.top + shape.points[i][1] * rect.height;
      if (fx < fl) fl = fx;
      if (fx > fr) fr = fx;
      if (fy < ft) ft = fy;
      if (fy > fb) fb = fy;
    }
    return { left: fl, top: ft, right: fr, bottom: fb };
  }
  return null;
}

export function unionBounds(a: Bounds | null, b: Bounds | null) {
  if (!a) return b;
  if (!b) return a;
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  };
}

export function shapeDocAnchorPoint(shape: Shape, rect: Rect) {
  if (!shape) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  if (shape.kind === "arrow") {
    return {
      x: rect.left + ((shape.x1 + shape.x2) / 2) * rect.width,
      y: rect.top + ((shape.y1 + shape.y2) / 2) * rect.height,
    };
  }
  if (shape.kind === "freehand") {
    if (!shape.points.length) return { x: rect.left, y: rect.top };
    return {
      x: rect.left + shape.points[0][0] * rect.width,
      y: rect.top + shape.points[0][1] * rect.height,
    };
  }
  if (shape.kind === "pin") {
    return { x: rect.left + shape.x * rect.width, y: rect.top + shape.y * rect.height };
  }
  return {
    x: rect.left + (shape.x + (shape.w || 0) / 2) * rect.width,
    y: rect.top + (shape.y + (shape.h || 0) / 2) * rect.height,
  };
}
