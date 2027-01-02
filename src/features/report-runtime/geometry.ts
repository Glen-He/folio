type Point = [number, number];
export function constrainDrawEnd(
  tool: string,
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  shiftKey: boolean,
) {
  if (!shiftKey) return { x: ex, y: ey };
  const dx = ex - sx,
    dy = ey - sy;
  if (tool === "rect" || tool === "ellipse") {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: sx + (dx >= 0 ? size : -size), y: sy + (dy >= 0 ? size : -size) };
  }
  if (tool === "arrow") {
    const len = Math.hypot(dx, dy);
    if (len < 1) return { x: ex, y: ey };
    const snapped = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return { x: sx + Math.cos(snapped) * len, y: sy + Math.sin(snapped) * len };
  }
  return { x: ex, y: ey };
}

function rdpSimplify(pts: Point[], eps: number): Point[] {
  if (pts.length <= 2) return pts;
  const first = pts[0],
    last = pts[pts.length - 1];
  const dx = last[0] - first[0],
    dy = last[1] - first[1];
  const denom = Math.hypot(dx, dy);
  let maxDist = -1,
    idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d =
      denom < 0.001
        ? Math.hypot(pts[i][0] - first[0], pts[i][1] - first[1])
        : Math.abs(dy * pts[i][0] - dx * pts[i][1] + last[0] * first[1] - last[1] * first[0]) / denom;
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdpSimplify(pts.slice(0, idx + 1), eps);
    const right = rdpSimplify(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

export function smoothFreehandPoints(rawPts: Point[]) {
  if (!rawPts || rawPts.length <= 2) return rawPts || [];
  // 1) 单次三点加权平滑去除鼠标抖动（固定首尾端点）
  const smoothed = [rawPts[0]];
  for (let i = 1; i < rawPts.length - 1; i++) {
    smoothed.push([
      rawPts[i - 1][0] * 0.25 + rawPts[i][0] * 0.5 + rawPts[i + 1][0] * 0.25,
      rawPts[i - 1][1] * 0.25 + rawPts[i][1] * 0.5 + rawPts[i + 1][1] * 0.25,
    ]);
  }
  smoothed.push(rawPts[rawPts.length - 1]);
  // 2) Ramer-Douglas-Peucker 轻度抽稀，配合渲染端二次贝塞尔曲线实现顺滑手绘线条
  const simplified = rdpSimplify(smoothed, 2.2);
  return simplified.length >= 2 ? simplified : [rawPts[0], rawPts[rawPts.length - 1]];
}

export function buildTaperedArrowPath(x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1,
    dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return "";
  const ux = dx / len,
    uy = dy / len;
  const nx = -uy,
    ny = ux;
  const headLen = Math.min(len * 0.42, Math.max(15, Math.min(25, 15 + len * 0.032)));
  const headHalfW = headLen * 0.56;
  const neckDist = headLen * 0.76;
  const neckHalfW = headLen * 0.2;
  const neckX = x2 - ux * neckDist,
    neckY = y2 - uy * neckDist;
  const wingX = x2 - ux * headLen,
    wingY = y2 - uy * headLen;
  const pts = [
    [x1, y1],
    [neckX + nx * neckHalfW, neckY + ny * neckHalfW],
    [wingX + nx * headHalfW, wingY + ny * headHalfW],
    [x2, y2],
    [wingX - nx * headHalfW, wingY - ny * headHalfW],
    [neckX - nx * neckHalfW, neckY - ny * neckHalfW],
  ];
  return (
    "M " +
    pts
      .map(function (p) {
        return p[0].toFixed(1) + " " + p[1].toFixed(1);
      })
      .join(" L ") +
    " Z"
  );
}
