import type { ReviewIframeEvent } from "@/features/report-protocol/review-event";
import { REVIEW_DISPLAY_COLORS } from "@/features/report-protocol/report-review-protocol";
const COLORS = REVIEW_DISPLAY_COLORS;
export function resolvePalette(color: keyof typeof REVIEW_DISPLAY_COLORS) {
  const tone = Object.hasOwn(COLORS, color) ? COLORS[color] : COLORS.danger;
  return { stroke: tone, hi: tone + "33" };
}
import type {
  AnnotationShapePayload,
  ReviewParentCommand,
} from "@/features/report-protocol/report-review-protocol";
import type { Rect } from "./shape-transform";
import { buildTaperedArrowPath } from "./geometry";
type Shape = AnnotationShapePayload["shapes"][number];
export type EditMeta = {
  targetKind: "item" | "draft";
  itemId: string | null;
  shapeIndex: number;
  payload: AnnotationShapePayload;
  freeCanvas?: boolean;
};
export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  return el;
}

function freehandPathD(pts: [number, number][], rect: Rect) {
  if (!pts || pts.length < 2) return "";
  const sx = function (p: [number, number]) {
    return rect.left + p[0] * rect.width;
  };
  const sy = function (p: [number, number]) {
    return rect.top + p[1] * rect.height;
  };
  let d = "M " + sx(pts[0]).toFixed(1) + " " + sy(pts[0]).toFixed(1);
  for (let i = 1; i < pts.length - 1; i++) {
    const x1 = sx(pts[i]),
      y1 = sy(pts[i]);
    const mx = (x1 + sx(pts[i + 1])) / 2,
      my = (y1 + sy(pts[i + 1])) / 2;
    d += " Q " + x1.toFixed(1) + " " + y1.toFixed(1) + " " + mx.toFixed(1) + " " + my.toFixed(1);
  }
  const last = pts[pts.length - 1];
  d += " L " + sx(last).toFixed(1) + " " + sy(last).toFixed(1);
  return d;
}

function appendHandle(
  group: SVGElement,
  x: number,
  y: number,
  cls: string,
  onDown: (event: PointerEvent) => void,
) {
  const h = svgEl("circle", {
    cx: x.toFixed(1),
    cy: y.toFixed(1),
    r: 4.5,
    class: "handle" + (cls ? " " + cls : ""),
  });
  h.addEventListener("pointerdown", onDown);
  group.appendChild(h);
}

export function createShapeRenderer(
  state: Pick<
    Extract<ReviewParentCommand, { type: "sync-state" }>,
    "canAnnotate" | "tool" | "activeItemId" | "selectedShapeIndex"
  >,
  emit: (event: ReviewIframeEvent) => void,
  startShapeDrag: (event: PointerEvent, meta: EditMeta & { mode: string; rect: Rect }) => void,
) {
  let lastHoverSent: string | null = null;
  function setHoverItem(itemId: string | null) {
    const next = itemId || null;
    if (lastHoverSent === next) return;
    lastHoverSent = next;
    emit({ type: "hover-item", itemId: next });
  }

  function bindItemInteraction(el: SVGElement | HTMLElement, itemId: string | null) {
    if (!itemId) return;
    el.addEventListener("mouseenter", function () {
      setHoverItem(itemId);
    });
    el.addEventListener("mouseleave", function () {
      if (lastHoverSent === itemId) setHoverItem(null);
    });
    el.addEventListener("dblclick", function (e) {
      if (!e.isTrusted) return;
      e.preventDefault();
      e.stopPropagation();
      emit({ type: "edit-item", itemId: itemId });
    });
  }

  function appendShapeSvg(
    group: SVGElement,
    shape: Shape,
    rect: Rect,
    palette: { stroke: string; hi: string },
    active: boolean,
    hovered: boolean,
    resolved: boolean,
    editMeta: EditMeta | null,
    onClick: ((e: MouseEvent) => void) | null,
  ) {
    const emphasized = active || hovered;
    const sw = emphasized ? 2.4 : 1.8;
    const fillOp = active ? "0.11" : hovered ? "0.10" : resolved ? "0.04" : "0.06";
    const canManipulate =
      editMeta !== null &&
      state.canAnnotate &&
      (state.tool === "pointer" || editMeta.targetKind === "draft");
    const freeCanvas = Boolean(editMeta && editMeta.freeCanvas);
    const totalShapes =
      editMeta && editMeta.payload && editMeta.payload.shapes ? editMeta.payload.shapes.length : 1;
    const showHandles =
      canManipulate &&
      active &&
      (editMeta.targetKind === "draft" || editMeta.itemId === state.activeItemId) &&
      (totalShapes <= 1 ||
        state.selectedShapeIndex === null ||
        state.selectedShapeIndex === editMeta.shapeIndex);
    const itemId = editMeta && editMeta.targetKind === "item" ? editMeta.itemId : null;

    if (shape.kind === "rect") {
      const rx = rect.left + shape.x * rect.width;
      const ry = rect.top + shape.y * rect.height;
      const rw = Math.max(8, shape.w * rect.width);
      const rh = Math.max(8, shape.h * rect.height);
      const rNode = svgEl("rect", {
        x: rx.toFixed(1),
        y: ry.toFixed(1),
        width: rw.toFixed(1),
        height: rh.toFixed(1),
        rx: 6,
        fill: palette.stroke,
        "fill-opacity": fillOp,
        stroke: palette.stroke,
        "stroke-width": sw,
        class: canManipulate ? "hit-move" : onClick ? "hit-shape" : "",
      });
      if (canManipulate) {
        rNode.addEventListener("pointerdown", function (e) {
          startShapeDrag(e, {
            targetKind: editMeta.targetKind,
            itemId: editMeta.itemId,
            shapeIndex: editMeta.shapeIndex,
            mode: "move",
            rect: rect,
            freeCanvas: freeCanvas,
            payload: editMeta.payload,
          });
        });
      } else if (onClick) {
        rNode.addEventListener("click", onClick);
      }
      bindItemInteraction(rNode, itemId);
      group.appendChild(rNode);
      if (showHandles) {
        const corners: [string, number, number, string][] = [
          ["nw", rx, ry, ""],
          ["ne", rx + rw, ry, "nesw"],
          ["sw", rx, ry + rh, "nesw"],
          ["se", rx + rw, ry + rh, ""],
        ];
        for (let c = 0; c < corners.length; c++) {
          (function (cn) {
            appendHandle(group, cn[1], cn[2], cn[3], function (e) {
              startShapeDrag(e, {
                targetKind: editMeta.targetKind,
                itemId: editMeta.itemId,
                shapeIndex: editMeta.shapeIndex,
                mode: cn[0],
                rect: rect,
                freeCanvas: freeCanvas,
                payload: editMeta.payload,
              });
            });
          })(corners[c]);
        }
      }
      return { bx: rx, by: ry };
    }

    if (shape.kind === "ellipse") {
      const ex = rect.left + (shape.x + shape.w / 2) * rect.width;
      const ey = rect.top + (shape.y + shape.h / 2) * rect.height;
      const erx = Math.max(6, (shape.w * rect.width) / 2);
      const ery = Math.max(6, (shape.h * rect.height) / 2);
      const bx = rect.left + shape.x * rect.width;
      const by = rect.top + shape.y * rect.height;
      const bw = Math.max(12, shape.w * rect.width);
      const bh = Math.max(12, shape.h * rect.height);
      const eNode = svgEl("ellipse", {
        cx: ex.toFixed(1),
        cy: ey.toFixed(1),
        rx: erx.toFixed(1),
        ry: ery.toFixed(1),
        fill: palette.stroke,
        "fill-opacity": fillOp,
        stroke: palette.stroke,
        "stroke-width": sw,
        class: canManipulate ? "hit-move" : onClick ? "hit-shape" : "",
      });
      if (canManipulate) {
        eNode.addEventListener("pointerdown", function (e) {
          startShapeDrag(e, {
            targetKind: editMeta.targetKind,
            itemId: editMeta.itemId,
            shapeIndex: editMeta.shapeIndex,
            mode: "move",
            rect: rect,
            freeCanvas: freeCanvas,
            payload: editMeta.payload,
          });
        });
      } else if (onClick) {
        eNode.addEventListener("click", onClick);
      }
      bindItemInteraction(eNode, itemId);
      group.appendChild(eNode);
      if (showHandles) {
        group.appendChild(
          svgEl("rect", {
            x: bx.toFixed(1),
            y: by.toFixed(1),
            width: bw.toFixed(1),
            height: bh.toFixed(1),
            fill: "none",
            stroke: "rgba(0,113,227,0.45)",
            "stroke-width": 1,
            "stroke-dasharray": "4 3",
          }),
        );
        const eCorners: [string, number, number, string][] = [
          ["nw", bx, by, ""],
          ["ne", bx + bw, by, "nesw"],
          ["sw", bx, by + bh, "nesw"],
          ["se", bx + bw, by + bh, ""],
        ];
        for (let ec = 0; ec < eCorners.length; ec++) {
          (function (cn) {
            appendHandle(group, cn[1], cn[2], cn[3], function (e) {
              startShapeDrag(e, {
                targetKind: editMeta.targetKind,
                itemId: editMeta.itemId,
                shapeIndex: editMeta.shapeIndex,
                mode: cn[0],
                rect: rect,
                freeCanvas: freeCanvas,
                payload: editMeta.payload,
              });
            });
          })(eCorners[ec]);
        }
      }
      return { bx: ex - erx * 0.7, by: ey - ery * 0.7 };
    }

    if (shape.kind === "arrow") {
      const ax1 = rect.left + shape.x1 * rect.width;
      const ay1 = rect.top + shape.y1 * rect.height;
      const ax2 = rect.left + shape.x2 * rect.width;
      const ay2 = rect.top + shape.y2 * rect.height;
      const arrowD = buildTaperedArrowPath(ax1, ay1, ax2, ay2);
      if (!arrowD) return null;
      const hitLine = svgEl("line", {
        x1: ax1.toFixed(1),
        y1: ay1.toFixed(1),
        x2: ax2.toFixed(1),
        y2: ay2.toFixed(1),
        stroke: "transparent",
        "stroke-width": 16,
        class: canManipulate ? "hit-move-stroke" : onClick ? "hit-shape" : "",
      });
      const arrowNode = svgEl("path", {
        d: arrowD,
        fill: palette.stroke,
        stroke: palette.stroke,
        "stroke-width": emphasized ? 2.1 : 1.6,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
        class: canManipulate ? "hit-move" : onClick ? "hit-shape" : "",
      });
      if (canManipulate) {
        const onArrowDown = function (e: PointerEvent) {
          startShapeDrag(e, {
            targetKind: editMeta.targetKind,
            itemId: editMeta.itemId,
            shapeIndex: editMeta.shapeIndex,
            mode: "move",
            rect: rect,
            freeCanvas: freeCanvas,
            payload: editMeta.payload,
          });
        };
        hitLine.addEventListener("pointerdown", onArrowDown);
        arrowNode.addEventListener("pointerdown", onArrowDown);
      } else if (onClick) {
        hitLine.addEventListener("click", onClick);
        arrowNode.addEventListener("click", onClick);
      }
      bindItemInteraction(arrowNode, itemId);
      bindItemInteraction(hitLine, itemId);
      group.appendChild(arrowNode);
      group.appendChild(hitLine);
      if (showHandles) {
        appendHandle(group, ax1, ay1, "move", function (e) {
          startShapeDrag(e, {
            targetKind: editMeta.targetKind,
            itemId: editMeta.itemId,
            shapeIndex: editMeta.shapeIndex,
            mode: "start",
            rect: rect,
            freeCanvas: freeCanvas,
            payload: editMeta.payload,
          });
        });
        appendHandle(group, ax2, ay2, "move", function (e) {
          startShapeDrag(e, {
            targetKind: editMeta.targetKind,
            itemId: editMeta.itemId,
            shapeIndex: editMeta.shapeIndex,
            mode: "end",
            rect: rect,
            freeCanvas: freeCanvas,
            payload: editMeta.payload,
          });
        });
      }
      const len = Math.hypot(ax2 - ax1, ay2 - ay1) || 1;
      const ux = (ax2 - ax1) / len,
        uy = (ay2 - ay1) / len;
      return { bx: ax1 - ux * 15, by: ay1 - uy * 15 };
    }

    if (shape.kind === "freehand") {
      const d = freehandPathD(shape.points, rect);
      const hitPath = svgEl("path", {
        d: d,
        fill: "none",
        stroke: "transparent",
        "stroke-width": 14,
        class: canManipulate ? "hit-move-stroke" : onClick ? "hit-shape" : "",
      });
      const pNode = svgEl("path", {
        d: d,
        fill: "none",
        stroke: palette.stroke,
        "stroke-width": sw + 0.5,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      });
      if (canManipulate) {
        hitPath.addEventListener("pointerdown", function (e) {
          startShapeDrag(e, {
            targetKind: editMeta.targetKind,
            itemId: editMeta.itemId,
            shapeIndex: editMeta.shapeIndex,
            mode: "move",
            rect: rect,
            freeCanvas: freeCanvas,
            payload: editMeta.payload,
          });
        });
      } else if (onClick) {
        hitPath.addEventListener("click", onClick);
      }
      bindItemInteraction(hitPath, itemId);
      group.appendChild(pNode);
      group.appendChild(hitPath);
      const first = shape.points[0] || [0, 0];
      return { bx: rect.left + first[0] * rect.width, by: rect.top + first[1] * rect.height };
    }

    if (shape.kind === "pin") {
      const px = rect.left + shape.x * rect.width;
      const py = rect.top + shape.y * rect.height;
      const ring = svgEl("circle", {
        cx: px.toFixed(1),
        cy: py.toFixed(1),
        r: emphasized ? 15 : 13,
        fill: palette.stroke,
        "fill-opacity": emphasized ? "0.20" : "0.12",
      });
      group.appendChild(ring);
      return {
        bx: px,
        by: py,
        isPin: true,
        pinEdit: canManipulate ? editMeta : null,
        rect: rect,
        freeCanvas: freeCanvas,
      };
    }
    return null;
  }

  return { bindItemInteraction, appendShapeSvg };
}
