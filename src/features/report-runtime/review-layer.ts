import type { ReviewIframeEvent, ReviewShortcutAction } from "@/features/report-protocol/review-event";
import type { LayerState } from "@/features/report-protocol/overlay-sync";
import { createInlineComposer } from "./inline-composer";
import type { createReading } from "./reading";
import { createShapeRenderer, svgEl, resolvePalette, type EditMeta } from "./shape-renderer";
import { docRectOf, normText, isOwnNode, scrollX, scrollY } from "./document-geometry";
import {
  clamp01,
  clampCoord,
  applyShapeTransform,
  shapeDocAnchorPoint,
  shapeDocBounds,
  unionBounds,
  type Rect,
} from "./shape-transform";
import { capturePageState, parsePagerSpan, restorePageState, createCameraRestorer } from "./camera";
import { collectTextMap } from "./text-map";
import {
  findSectionContextAtY,
  detailsSummaryOf,
  orderAt,
  pickAnchorTarget,
  resolveSectionRoot,
  resolveContainer,
  quoteContext,
  resolveTextQuote,
  resolveSectionAnchor,
} from "./anchors";
import { overlayStyle } from "./overlay-style";
import { constrainDrawEnd, smoothFreehandPoints } from "./geometry";
import { REVIEW_THEME_ROLES } from "@/features/report-protocol/report-review-protocol";
import type {
  ReviewParentCommand,
  ReviewDrawTool,
  AnnotationShapePayload,
  TextQuotePayload,
  ReviewOverlayItem,
} from "@/features/report-protocol/report-review-protocol";
type Shape = AnnotationShapePayload["shapes"][number];
type Item = ReviewOverlayItem;
type Preview = {
  preview: string;
  authorName?: string;
  background: string;
  badgeText: string;
  replyCount?: number;
};
type Drawing = {
  tool: ReviewDrawTool;
  sx: number;
  sy: number;
  startEl: Element | null;
  rawPoints: [number, number][];
  previewShape: Shape | null;
};
type Drag = Omit<EditMeta, "payload"> & {
  mode: string;
  rect: Rect;
  origPayload: AnnotationShapePayload;
  workingPayload: AnnotationShapePayload;
  sx: number;
  sy: number;
  moved: boolean;
};

export function createReviewLayer(
  state: LayerState,
  emit: (event: ReviewIframeEvent) => void,
  reading: ReturnType<typeof createReading>,
  cameras: ReturnType<typeof createCameraRestorer>,
) {
  const { afterReadingLayout, rememberPosition } = reading;
  const { restoreCameraViewIn } = cameras;
  let composer: ReturnType<typeof createInlineComposer>;
  let themeReady = false;
  const themeRoles = REVIEW_THEME_ROLES;
  let host: HTMLDivElement,
    root: ShadowRoot,
    svgLayer: SVGSVGElement,
    badgeLayer: HTMLDivElement,
    captureLayer: HTMLDivElement,
    selPill: HTMLButtonElement,
    pinPreview: HTMLDivElement,
    pulseLayer: HTMLDivElement;
  let spacePanActive = false;
  let drawing: Drawing | null = null;
  let dragging: Drag | null = null;
  let rafId = 0;
  let lastAnchorReport = "";
  let pendingSelection: TextQuotePayload | null = null;
  function ensureLayer() {
    if (host && host.isConnected) return;
    host = document.createElement("div");
    host.setAttribute("data-viewer-review-layer", "");
    host.style.cssText =
      "position:absolute!important;top:0!important;left:0!important;width:0!important;height:0!important;overflow:visible!important;pointer-events:none!important;z-index:2147483000!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;display:none;";
    root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = overlayStyle;
    root.appendChild(style);

    captureLayer = document.createElement("div");
    captureLayer.className = "capture";
    root.appendChild(captureLayer);

    svgLayer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgLayer.setAttribute("class", "svg");
    root.appendChild(svgLayer);

    badgeLayer = document.createElement("div");
    badgeLayer.className = "badges";
    root.appendChild(badgeLayer);

    pulseLayer = document.createElement("div");
    pulseLayer.className = "pulse";
    root.appendChild(pulseLayer);

    selPill = document.createElement("button");
    selPill.type = "button";
    selPill.className = "sel-pill";
    selPill.textContent = "批注选中内容";
    selPill.addEventListener("mousedown", function (e) {
      e.preventDefault();
    });
    selPill.addEventListener("click", function (e) {
      if (!e.isTrusted || !pendingSelection) return;
      const payload = pendingSelection;
      hideSelPill();
      try {
        const s = window.getSelection();
        if (s) s.removeAllRanges();
      } catch {}
      emit({ type: "propose-anchor", anchor: { anchorType: "text_quote", anchorPayload: payload } });
    });
    root.appendChild(selPill);

    pinPreview = document.createElement("div");
    pinPreview.className = "pin-preview";
    root.appendChild(pinPreview);

    composer?.dispose();
    composer = createInlineComposer(root, svgLayer, state, emit, scheduleRender, () => {
      hideSelPill();
      hideTooltip();
    });
    bindCaptureEvents();
    (document.documentElement || document.body).appendChild(host);
  }

  function applySpacePan(active: boolean) {
    const next = Boolean(active && state.enabled && state.canAnnotate && state.tool !== "pointer");
    if (spacePanActive === next) return;
    spacePanActive = next;
    if (!captureLayer || !badgeLayer) return;
    const drawOn = state.enabled && state.canAnnotate && state.tool !== "pointer" && !spacePanActive;
    captureLayer.classList.toggle("on", drawOn);
    badgeLayer.classList.toggle("drawing", drawOn);
  }

  function hideSelPill() {
    pendingSelection = null;
    if (selPill) selPill.style.display = "none";
  }

  function elementUnderPoint(clientX: number, clientY: number) {
    const prevDisplay = host ? host.style.display : "";
    if (host) host.style.display = "none";
    const els = document.elementsFromPoint(clientX, clientY);
    if (host) host.style.display = prevDisplay;
    for (let i = 0; i < els.length; i++) {
      if (!isOwnNode(els[i]) && els[i] !== document.documentElement) return els[i];
    }
    return document.body;
  }

  const { bindItemInteraction, appendShapeSvg } = createShapeRenderer(state, emit, startShapeDrag);
  function startShapeDrag(e: PointerEvent, meta: EditMeta & { mode: string; rect: Rect }) {
    if (!e.isTrusted || e.button !== 0 || !state.canAnnotate) return;
    e.preventDefault();
    e.stopPropagation();
    hideTooltip();
    state.selectedShapeIndex = meta.shapeIndex;
    emit({
      type: "select-shape",
      targetKind: meta.targetKind,
      itemId: meta.itemId || null,
      shapeIndex: meta.shapeIndex,
    });
    if (meta.targetKind === "item" && meta.itemId && state.activeItemId !== meta.itemId) {
      state.activeItemId = meta.itemId;
      emit({ type: "select-item", itemId: meta.itemId });
    }
    dragging = {
      targetKind: meta.targetKind,
      itemId: meta.itemId || null,
      shapeIndex: meta.shapeIndex,
      mode: meta.mode,
      rect: meta.rect,
      freeCanvas: Boolean(meta.freeCanvas),
      origPayload: structuredClone(meta.payload),
      workingPayload: structuredClone(meta.payload),
      sx: e.clientX + scrollX(),
      sy: e.clientY + scrollY(),
      moved: false,
    };
    scheduleRender();
  }

  function showPinPreview(docX: number, docY: number, info: Preview | null) {
    if (!pinPreview || !state.drawerCollapsed || dragging || drawing || state.draftAnchor || !info)
      return;
    const bodyText = String(info.preview || "").trim();
    if (!bodyText && !info.authorName) return;
    while (pinPreview.firstChild) pinPreview.removeChild(pinPreview.firstChild);
    const head = document.createElement("div");
    head.className = "pin-preview-head";
    const num = document.createElement("span");
    num.className = "pin-preview-num";
    num.style.background = info.background;
    num.textContent = "#" + info.badgeText;
    head.appendChild(num);
    if (info.authorName) {
      const name = document.createElement("span");
      name.className = "pin-preview-name";
      name.textContent = info.authorName;
      head.appendChild(name);
    }
    if (info.replyCount && info.replyCount > 0) {
      const meta = document.createElement("span");
      meta.className = "pin-preview-meta";
      meta.textContent = info.replyCount + " 条回复";
      head.appendChild(meta);
    }
    pinPreview.appendChild(head);
    if (bodyText) {
      const body = document.createElement("div");
      body.className = "pin-preview-body";
      body.textContent = bodyText;
      pinPreview.appendChild(body);
    }
    const vx = docX - scrollX();
    const vy = docY - scrollY();
    pinPreview.style.left = Math.max(136, Math.min(window.innerWidth - 136, vx)) + "px";
    pinPreview.style.top = Math.max(60, vy) + "px";
    pinPreview.style.display = "flex";
  }

  function hideTooltip() {
    if (pinPreview) pinPreview.style.display = "none";
  }

  // 先固定选中编号，其他编号就近避让。引线不参与命中或截图。
  function arrangeBadges() {
    const placed: { x: number; y: number }[] = [],
      nodes = Array.from(badgeLayer.querySelectorAll("button"));
    if (nodes.length < 2) return;
    nodes.sort(function (a, b) {
      return Number(b.classList.contains("active")) - Number(a.classList.contains("active"));
    });
    nodes.forEach(function (b) {
      const x = parseFloat(b.style.left),
        y = parseFloat(b.style.top);
      let dx = x,
        dy = y;
      for (let i = 0; i < 40; i++) {
        if (
          !placed.some(function (p) {
            return Math.abs(p.x - dx) < 30 && Math.abs(p.y - dy) < 28;
          })
        )
          break;
        const angle = (i * Math.PI) / 4,
          dist = (1 + Math.floor(i / 8)) * 32;
        dx = Math.max(
          14,
          Math.min(document.documentElement.scrollWidth - 14, x + dist * Math.cos(angle)),
        );
        dy = Math.max(
          14,
          Math.min(document.documentElement.scrollHeight - 14, y + dist * Math.sin(angle)),
        );
      }
      placed.push({ x: dx, y: dy });
      if (x === dx && y === dy) return;
      b.style.left = dx + "px";
      b.style.top = dy + "px";
      svgLayer.appendChild(
        svgEl("line", {
          x1: x,
          y1: y,
          x2: dx,
          y2: dy,
          stroke: b.style.backgroundColor,
          "stroke-width": 1,
          "pointer-events": "none",
        }),
      );
    });
  }
  function makeBadge(
    docX: number,
    docY: number,
    text: string,
    colorHex: string,
    active: boolean,
    hovered: boolean,
    resolved: boolean,
    previewInfo: Preview | null,
    itemId: string | null,
    pinDragMeta: (EditMeta & { rect: Rect }) | null,
  ) {
    const b = document.createElement("button");
    b.type = "button";
    b.className =
      "badge" +
      (active ? " active" : "") +
      (hovered && !active ? " hovered" : "") +
      (resolved ? " resolved" : "") +
      (pinDragMeta ? " movable" : "");
    b.style.left = docX.toFixed(1) + "px";
    b.style.top = docY.toFixed(1) + "px";
    b.style.background = colorHex;
    b.textContent = text;
    if (!itemId) b.setAttribute("data-draft", "");
    if (pinDragMeta) {
      b.addEventListener("pointerdown", function (e) {
        startShapeDrag(e, {
          targetKind: pinDragMeta.targetKind,
          itemId: pinDragMeta.itemId,
          shapeIndex: pinDragMeta.shapeIndex,
          mode: "move",
          rect: pinDragMeta.rect,
          freeCanvas: pinDragMeta.freeCanvas,
          payload: pinDragMeta.payload,
        });
      });
    } else if (itemId) {
      b.addEventListener("click", function (e) {
        if (!e.isTrusted) return;
        e.stopPropagation();
        emit({ type: "select-item", itemId: itemId });
      });
    }
    bindItemInteraction(b, itemId);
    if (previewInfo) {
      b.addEventListener("mouseenter", function () {
        showPinPreview(docX, docY, previewInfo);
      });
      b.addEventListener("mouseleave", hideTooltip);
    }
    return b;
  }

  function onOtherPage(item: Item) {
    const fp =
      item.anchorType === "annotation_shape" ? item.anchorPayload.container : item.anchorPayload;
    if (!fp || !("pageNumber" in fp) || !fp.pageNumber) return false;
    const card = resolveSectionRoot(fp.sectionTitle, fp.sectionIndex);
    const bar = card.querySelectorAll(".pages,.catalog-pages")[fp.pagerIndex || 0];
    const pg = parsePagerSpan(bar);
    return pg && pg.page !== fp.pageNumber && pg.total >= fp.pageNumber;
  }

  function renderOverlay() {
    rafId = 0;
    if (!host) return;
    while (svgLayer.firstChild) svgLayer.removeChild(svgLayer.firstChild);
    while (badgeLayer.firstChild) badgeLayer.removeChild(badgeLayer.firstChild);

    if (!state.enabled) {
      host.style.display = "none";
      captureLayer.classList.remove("on");
      captureLayer.style.pointerEvents = "";
      spacePanActive = false;
      hideSelPill();
      hideTooltip();
      composer.updateInlineComposer(null, 0, 0, false);
      return;
    }
    if (!state.drawerCollapsed) hideTooltip();
    host.style.display = "";

    const docW = Math.max(document.documentElement.scrollWidth || 0, window.innerWidth || 0);
    const docH = Math.max(document.documentElement.scrollHeight || 0, window.innerHeight || 0);
    svgLayer.setAttribute("width", String(docW));
    svgLayer.setAttribute("height", String(docH));
    svgLayer.style.width = docW + "px";
    svgLayer.style.height = docH + "px";

    if (state.canAnnotate && state.tool !== "pointer" && !spacePanActive) {
      captureLayer.classList.add("on");
      badgeLayer.classList.add("drawing");
      captureLayer.style.pointerEvents = "";
      hideSelPill();
    } else {
      captureLayer.classList.remove("on");
      badgeLayer.classList.remove("drawing");
      captureLayer.style.pointerEvents = "";
    }

    const sxNow = scrollX(),
      syNow = scrollY();
    const matchedIds = [];
    const orphanedIds = [];
    let draftBounds = null;

    if (state.showMarks) {
      for (let i = 0; i < state.items.length; i++) {
        const item = state.items[i];
        if ((state.currentOnly && item.id !== state.currentItemId) || onOtherPage(item)) continue;
        const palette = resolvePalette(item.color);
        const isActive = item.id === (state.activeItemId || state.currentItemId);
        const isHovered = item.id === state.hoveredItemId;
        const pvInfo = {
          badgeText: item.badgeText,
          background: palette.stroke,
          authorName: item.authorName || "",
          replyCount: item.replyCount || 0,
          preview: item.preview || "",
        };
        const onSelect = (function (id: string) {
          return function (e: MouseEvent) {
            if (!e.isTrusted) return;
            e.stopPropagation();
            emit({ type: "select-item", itemId: id });
          };
        })(item.id);

        if (item.anchorType === "annotation_shape") {
          const activePayload =
            dragging && dragging.targetKind === "item" && dragging.itemId === item.id
              ? dragging.workingPayload
              : item.anchorPayload;
          const resolved = resolveContainer(activePayload && activePayload.container, false);
          if (!resolved) {
            orphanedIds.push(item.id);
            continue;
          }
          matchedIds.push(item.id);
          if (resolved.hiddenInDetails) {
            const dr = docRectOf(resolved.el);
            if (dr.width > 0 && dr.height > 0) {
              badgeLayer.appendChild(
                makeBadge(
                  dr.right - 16,
                  dr.top + 16,
                  item.badgeText,
                  palette.stroke,
                  isActive,
                  isHovered,
                  item.resolved,
                  pvInfo,
                  item.id,
                  null,
                ),
              );
            }
            continue;
          }
          const rect = docRectOf(resolved.el);
          if (rect.width < 2 || rect.height < 2) continue;
          const g = svgEl("g", {});
          let badgePos = null;
          const shapes = (activePayload && activePayload.shapes) || [];
          const itemClick = state.tool === "pointer" ? onSelect : null;
          for (let s = 0; s < shapes.length; s++) {
            const editMeta = {
              targetKind: "item" as const,
              itemId: item.id,
              shapeIndex: s,
              payload: activePayload,
              freeCanvas: resolved.freeCanvas,
            };
            const pos = appendShapeSvg(
              g,
              shapes[s],
              rect,
              palette,
              isActive,
              isHovered,
              item.resolved,
              editMeta,
              itemClick,
            );
            if (!badgePos && pos) badgePos = pos;
          }
          svgLayer.appendChild(g);
          if (badgePos) {
            const pinDrag =
              badgePos.isPin && badgePos.pinEdit
                ? {
                    targetKind: "item" as const,
                    itemId: item.id,
                    shapeIndex: 0,
                    rect: rect,
                    freeCanvas: resolved.freeCanvas,
                    payload: activePayload,
                  }
                : null;
            badgeLayer.appendChild(
              makeBadge(
                badgePos.bx,
                badgePos.by,
                item.badgeText,
                palette.stroke,
                isActive,
                isHovered,
                item.resolved,
                pvInfo,
                item.id,
                pinDrag,
              ),
            );
          }
        } else if (item.anchorType === "text_quote") {
          const tq = resolveTextQuote(item.anchorPayload, false);
          if (!tq) {
            orphanedIds.push(item.id);
            continue;
          }
          matchedIds.push(item.id);
          if (tq.hiddenInDetails && tq.el) {
            const tr = docRectOf(tq.el);
            if (tr.width > 0 && tr.height > 0) {
              badgeLayer.appendChild(
                makeBadge(
                  tr.right - 16,
                  tr.top + 16,
                  item.badgeText,
                  palette.stroke,
                  isActive,
                  isHovered,
                  item.resolved,
                  pvInfo,
                  item.id,
                  null,
                ),
              );
            }
            continue;
          }
          if (!tq.range) continue;
          const rects = tq.range.getClientRects();
          let firstRect = null;
          for (let r = 0; r < rects.length; r++) {
            const cr = rects[r];
            if (cr.width < 1 || cr.height < 1) continue;
            const dl = cr.left + sxNow,
              dt = cr.top + syNow,
              db = cr.bottom + syNow;
            if (!firstRect) firstRect = { left: dl, top: dt };
            const hi = svgEl("rect", {
              x: dl.toFixed(1),
              y: dt.toFixed(1),
              width: cr.width.toFixed(1),
              height: cr.height.toFixed(1),
              rx: 3,
              fill: palette.hi,
              "fill-opacity": item.resolved ? "0.45" : isActive || isHovered ? "1" : "0.75",
              class: "hit-fill",
            });
            hi.addEventListener("click", onSelect);
            bindItemInteraction(hi, item.id);
            svgLayer.appendChild(hi);
            const ul = svgEl("line", {
              x1: dl.toFixed(1),
              y1: db.toFixed(1),
              x2: (dl + cr.width).toFixed(1),
              y2: db.toFixed(1),
              stroke: palette.stroke,
              "stroke-width": isActive || isHovered ? 2.2 : 1.5,
            });
            svgLayer.appendChild(ul);
          }
          if (firstRect) {
            badgeLayer.appendChild(
              makeBadge(
                firstRect.left,
                firstRect.top - 4,
                item.badgeText,
                palette.stroke,
                isActive,
                isHovered,
                item.resolved,
                pvInfo,
                item.id,
                null,
              ),
            );
          }
        } else if (item.anchorType === "section") {
          const secEl = resolveSectionAnchor(item.anchorPayload);
          if (!secEl) {
            orphanedIds.push(item.id);
            continue;
          }
          matchedIds.push(item.id);
          const sr = docRectOf(secEl);
          if (sr.width > 0 && sr.height > 0) {
            badgeLayer.appendChild(
              makeBadge(
                sr.left - 12,
                sr.top + sr.height / 2,
                item.badgeText,
                palette.stroke,
                isActive,
                isHovered,
                item.resolved,
                pvInfo,
                item.id,
                null,
              ),
            );
          }
        } else {
          matchedIds.push(item.id);
        }
      }
    }

    arrangeBadges();
    // 隐藏已保存的标记时，仍需显示正在绘制的草稿和输入框。
    if (state.draftAnchor) {
      const da = state.draftAnchor;
      if (da.anchorType === "annotation_shape") {
        const dp =
          dragging && dragging.targetKind === "draft" ? dragging.workingPayload : da.anchorPayload;
        const dPal = resolvePalette(dp.color);
        const dRes = resolveContainer(dp.container, false);
        if (dRes && !dRes.hiddenInDetails) {
          const dRect = docRectOf(dRes.el);
          const dg = svgEl("g", { "data-draft": "" });
          let dPinPos = null;
          for (let ds = 0; ds < dp.shapes.length; ds++) {
            const dMeta = {
              targetKind: "draft" as const,
              itemId: null,
              shapeIndex: ds,
              payload: dp,
              freeCanvas: dRes.freeCanvas,
            };
            const dPos = appendShapeSvg(dg, dp.shapes[ds], dRect, dPal, true, false, false, dMeta, null);
            if (dPos && dPos.isPin && !dPinPos) dPinPos = dPos;
            draftBounds = unionBounds(draftBounds, shapeDocBounds(dp.shapes[ds], dRect));
          }
          svgLayer.appendChild(dg);
          if (dPinPos) {
            const dPinDrag = dPinPos.pinEdit
              ? {
                  targetKind: "draft" as const,
                  itemId: null,
                  shapeIndex: 0,
                  rect: dRect,
                  freeCanvas: dRes.freeCanvas,
                  payload: dp,
                }
              : null;
            badgeLayer.appendChild(
              makeBadge(
                dPinPos.bx,
                dPinPos.by,
                "•",
                dPal.stroke,
                true,
                false,
                false,
                null,
                null,
                dPinDrag,
              ),
            );
          }
        }
      } else if (da.anchorType === "text_quote") {
        const dtPal = resolvePalette(da.anchorPayload.color);
        const dtRes = resolveTextQuote(da.anchorPayload, false);
        if (dtRes && !dtRes.hiddenInDetails && dtRes.range) {
          const dRects = dtRes.range.getClientRects();
          for (let dr2 = 0; dr2 < dRects.length; dr2++) {
            const rr = dRects[dr2];
            if (rr.width < 1 || rr.height < 1) continue;
            const dl2 = rr.left + sxNow,
              dt2 = rr.top + syNow;
            svgLayer.appendChild(
              svgEl("rect", {
                x: dl2.toFixed(1),
                y: dt2.toFixed(1),
                width: rr.width.toFixed(1),
                height: rr.height.toFixed(1),
                rx: 3,
                fill: dtPal.hi,
                stroke: dtPal.stroke,
                "stroke-width": 1.5,
                "stroke-dasharray": "4 2",
              }),
            );
            draftBounds = unionBounds(draftBounds, {
              left: dl2,
              top: dt2,
              right: dl2 + rr.width,
              bottom: dt2 + rr.height,
            });
          }
        }
      }
    }

    composer.updateInlineComposer(draftBounds, docW, docH, !!drawing || !!dragging);

    if (drawing && drawing.previewShape) {
      const pal = resolvePalette(state.color);
      const pg = svgEl("g", {});
      const unitRect = { left: 0, top: 0, width: 1, height: 1, right: 1, bottom: 1 };
      appendShapeSvg(pg, drawing.previewShape, unitRect, pal, true, false, false, null, null);
      svgLayer.appendChild(pg);
    }

    const reportKey = matchedIds.join(",") + "|" + orphanedIds.join(",");
    if (reportKey !== lastAnchorReport) {
      lastAnchorReport = reportKey;
      emit({ type: "anchor-status", matchedIds: matchedIds, orphanedIds: orphanedIds });
    }
  }

  function scheduleRender() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(renderOverlay);
  }

  function triggerPulse(docX: number, docY: number) {
    if (!pulseLayer) return;
    while (pulseLayer.firstChild) pulseLayer.removeChild(pulseLayer.firstChild);
    const ring = document.createElement("div");
    ring.className = "pulse-ring";
    ring.style.left = docX.toFixed(1) + "px";
    ring.style.top = docY.toFixed(1) + "px";
    ring.addEventListener(
      "animationend",
      function () {
        ring.remove();
      },
      { once: true },
    );
    pulseLayer.appendChild(ring);
  }

  function focusItem(itemId: string) {
    let target = null;
    for (let i = 0; i < state.items.length; i++) {
      if (state.items[i].id === itemId) {
        target = state.items[i];
        break;
      }
    }
    if (!target) return;
    rememberPosition();
    const focusEpoch = reading.epoch;
    state.activeItemId = itemId;

    const scrollToPoint = function (docX: number, docY: number) {
      if (focusEpoch !== reading.epoch) return;
      window.scrollTo({
        top: Math.max(0, docY - window.innerHeight * 0.42),
        left: state.floatingDrawer ? 0 : Math.max(0, docX - window.innerWidth / 2),
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
      if (state.floatingDrawer && isFinite(docX)) {
        emit({ type: "reveal-x", x: Math.round(docX) });
      }
      scheduleRender();
      triggerPulse(docX, docY);
    };

    if (target.anchorType === "annotation_shape") {
      const fp = target.anchorPayload && target.anchorPayload.container;
      // 1) 若标注所属卡片存在分页状态，先翻回原页码（使后续折叠行或表格行进入 DOM）
      let pageFlipped = false;
      if (fp && fp.pageNumber) {
        const cardForPager = resolveSectionRoot(fp.sectionTitle, fp.sectionIndex);
        pageFlipped = restorePageState(cardForPager, fp.pageNumber, fp.pagerIndex || 0);
      }
      // 2) 展开所属折叠 <details> 并解析容器；改版失效时降级滚至所属章节
      const res = resolveContainer(fp, true);
      if (!res) {
        const fbSec = resolveSectionAnchor({
          sectionTitle: fp && fp.sectionTitle,
          sectionIndex: fp && fp.sectionIndex,
          elementId: fp && fp.elementId,
        });
        if (fbSec) {
          const fbR = docRectOf(fbSec);
          scrollToPoint(fbR.left + 20, fbR.top + fbR.height / 2);
        }
        return;
      }
      // 3) 若含 3Dmol 相机视角快照，自动还原视角（等待懒加载 3Dmol data-ready 就绪）
      if (fp && fp.cameraView) {
        restoreCameraViewIn(res.el, fp);
      }
      const runScroll = function () {
        const rect = docRectOf(res.el);
        const pt = shapeDocAnchorPoint(
          target.anchorPayload.shapes && target.anchorPayload.shapes[0],
          rect,
        );
        scrollToPoint(pt.x, pt.y);
      };
      // 展开折叠行或翻页后等待报告自身 toggle rAF 稳态，避免定位滚动被回调拉回
      if (res.openedDetails || pageFlipped) {
        afterReadingLayout(focusEpoch, runScroll);
      } else {
        window.requestAnimationFrame(runScroll);
      }
    } else if (target.anchorType === "text_quote") {
      const quote = target.anchorPayload;
      if (quote.pageNumber)
        restorePageState(
          resolveSectionRoot(quote.sectionTitle, quote.sectionIndex),
          quote.pageNumber,
          quote.pagerIndex,
        );
      const tq = resolveTextQuote(quote, true);
      if (!tq || !tq.range) {
        const tqSec = resolveSectionAnchor({
          sectionTitle: target.anchorPayload && target.anchorPayload.sectionTitle,
          sectionIndex: target.anchorPayload && target.anchorPayload.sectionIndex,
        });
        if (tqSec) {
          const tqR = docRectOf(tqSec);
          scrollToPoint(tqR.left + 20, tqR.top + tqR.height / 2);
        }
        return;
      }
      window.requestAnimationFrame(function () {
        const fr = tq.range.getBoundingClientRect();
        scrollToPoint(
          fr.left + scrollX() + Math.min(40, fr.width / 2),
          fr.top + scrollY() + fr.height / 2,
        );
      });
    } else if (target.anchorType === "section") {
      const secEl = resolveSectionAnchor(target.anchorPayload);
      if (!secEl) return;
      const rect = docRectOf(secEl);
      scrollToPoint(rect.left + 20, rect.top + rect.height / 2);
    }
  }

  function nudgeSelected(dxPx: number, dyPx: number) {
    if (!state.canAnnotate || (!dxPx && !dyPx)) return;
    const isDraft = state.draftAnchor?.anchorType === "annotation_shape";
    let payload = null,
      itemId = null;
    if (state.draftAnchor?.anchorType === "annotation_shape") {
      payload = structuredClone(state.draftAnchor.anchorPayload);
    } else if (state.tool === "pointer" && state.activeItemId) {
      for (let i = 0; i < state.items.length; i++) {
        const item = state.items[i];
        if (item.id === state.activeItemId && item.anchorType === "annotation_shape") {
          payload = structuredClone(item.anchorPayload);
          itemId = state.items[i].id;
          break;
        }
      }
    }
    if (!payload || !payload.shapes || !payload.shapes.length) return;
    const res = resolveContainer(payload.container, false);
    if (!res || res.hiddenInDetails) return;
    const rect = docRectOf(res.el);
    if (rect.width < 2 || rect.height < 2) return;
    const dxN = dxPx / rect.width,
      dyN = dyPx / rect.height;
    const idx =
      typeof state.selectedShapeIndex === "number" &&
      state.selectedShapeIndex >= 0 &&
      state.selectedShapeIndex < payload.shapes.length
        ? state.selectedShapeIndex
        : -1;
    if (idx >= 0) {
      payload.shapes[idx] = applyShapeTransform(
        payload.shapes[idx],
        "move",
        dxN,
        dyN,
        res.freeCanvas,
        rect,
        false,
      );
    } else {
      for (let j = 0; j < payload.shapes.length; j++) {
        payload.shapes[j] = applyShapeTransform(
          payload.shapes[j],
          "move",
          dxN,
          dyN,
          res.freeCanvas,
          rect,
          false,
        );
      }
    }
    if (isDraft) {
      state.draftAnchor = { anchorType: "annotation_shape", anchorPayload: payload };
      emit({ type: "update-draft-anchor", anchor: state.draftAnchor });
    } else if (itemId) {
      for (let k = 0; k < state.items.length; k++) {
        if (state.items[k].id === itemId) {
          state.items[k].anchorPayload = payload;
          break;
        }
      }
      emit({ type: "update-item-anchor", itemId: itemId, anchorPayload: payload });
    }
    scheduleRender();
  }

  window.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    const curX = e.clientX + scrollX();
    const curY = e.clientY + scrollY();
    const dx = curX - dragging.sx;
    const dy = curY - dragging.sy;
    if (!dragging.moved && Math.hypot(dx, dy) < 3) return;
    dragging.moved = true;
    const w = Math.max(1, dragging.rect.width);
    const h = Math.max(1, dragging.rect.height);
    const origShape = dragging.origPayload.shapes[dragging.shapeIndex];
    if (!origShape) return;
    dragging.workingPayload.shapes[dragging.shapeIndex] = applyShapeTransform(
      origShape,
      dragging.mode,
      dx / w,
      dy / h,
      dragging.freeCanvas,
      dragging.rect,
      Boolean(e.shiftKey),
    );
    scheduleRender();
  });

  window.addEventListener("pointerup", function () {
    if (!dragging) return;
    const d = dragging;
    dragging = null;
    if (!d.moved) {
      scheduleRender();
      return;
    }
    if (d.targetKind === "draft") {
      state.draftAnchor = { anchorType: "annotation_shape", anchorPayload: d.workingPayload };
      emit({ type: "update-draft-anchor", anchor: state.draftAnchor });
    } else if (d.targetKind === "item" && d.itemId) {
      for (let i = 0; i < state.items.length; i++) {
        if (state.items[i].id === d.itemId) {
          state.items[i].anchorPayload = d.workingPayload;
          break;
        }
      }
      emit({ type: "update-item-anchor", itemId: d.itemId, anchorPayload: d.workingPayload });
    }
    scheduleRender();
  });

  function bindCaptureEvents() {
    captureLayer.addEventListener("pointermove", function (e) {
      if (!drawing || !state.canAnnotate || state.tool === "pointer") return;
      const rawX = e.clientX + scrollX();
      const rawY = e.clientY + scrollY();
      if (drawing.tool === "rect" || drawing.tool === "ellipse") {
        const cp = constrainDrawEnd(
          drawing.tool,
          drawing.sx,
          drawing.sy,
          rawX,
          rawY,
          Boolean(e.shiftKey),
        );
        const x = Math.min(drawing.sx, cp.x);
        const y = Math.min(drawing.sy, cp.y);
        const w = Math.abs(cp.x - drawing.sx);
        const h = Math.abs(cp.y - drawing.sy);
        drawing.previewShape = { kind: drawing.tool, x: x, y: y, w: w, h: h };
      } else if (drawing.tool === "arrow") {
        const ap = constrainDrawEnd("arrow", drawing.sx, drawing.sy, rawX, rawY, Boolean(e.shiftKey));
        drawing.previewShape = { kind: "arrow", x1: drawing.sx, y1: drawing.sy, x2: ap.x, y2: ap.y };
      } else if (drawing.tool === "freehand") {
        const last = drawing.rawPoints[drawing.rawPoints.length - 1];
        if (Math.hypot(rawX - last[0], rawY - last[1]) >= 3 && drawing.rawPoints.length < 240) {
          drawing.rawPoints.push([rawX, rawY]);
        }
        drawing.previewShape = { kind: "freehand", points: drawing.rawPoints.slice() };
      }
      scheduleRender();
    });

    captureLayer.addEventListener("pointerdown", function (e) {
      if (!e.isTrusted || e.button !== 0 || !state.canAnnotate || state.tool === "pointer") return;
      e.preventDefault();
      const docX = e.clientX + scrollX();
      const docY = e.clientY + scrollY();
      const startEl = elementUnderPoint(e.clientX, e.clientY);
      if (state.tool === "pin") {
        const target = pickAnchorTarget(startEl, startEl, docY);
        const rect = docRectOf(target.el);
        if (rect.width < 2 || rect.height < 2) return;
        const norm = target.freeCanvas ? clampCoord : clamp01;
        const shape: Shape = {
          kind: "pin",
          x: norm((docX - rect.left) / rect.width),
          y: norm((docY - rect.top) / rect.height),
        };
        emit({
          type: "propose-anchor",
          anchor: {
            anchorType: "annotation_shape",
            anchorPayload: {
              color: state.color,
              container: target.fingerprint,
              shapes: [shape],
            },
          },
        });
        return;
      }
      try {
        captureLayer.setPointerCapture(e.pointerId);
      } catch {}
      drawing = {
        tool: state.tool,
        sx: docX,
        sy: docY,
        startEl: startEl,
        rawPoints: [[docX, docY]],
        previewShape: null,
      };
    });

    captureLayer.addEventListener("pointerup", function (e) {
      if (!drawing) return;
      const d = drawing;
      drawing = null;
      try {
        captureLayer.releasePointerCapture(e.pointerId);
      } catch {}
      const rawEndX = e.clientX + scrollX();
      const rawEndY = e.clientY + scrollY();
      const constrainedEnd = constrainDrawEnd(d.tool, d.sx, d.sy, rawEndX, rawEndY, Boolean(e.shiftKey));
      const endX = constrainedEnd.x;
      const endY = constrainedEnd.y;
      const endEl = elementUnderPoint(endX - scrollX(), endY - scrollY());
      const target = pickAnchorTarget(
        d.startEl,
        endEl,
        d.tool === "arrow" ? endY : Math.min(d.sy, endY),
        d.tool === "arrow",
      );
      const rect = docRectOf(target.el);
      if (rect.width < 4 || rect.height < 4) {
        scheduleRender();
        return;
      }
      const norm = target.freeCanvas ? clampCoord : clamp01;

      let shape: Shape | null = null;
      if (d.tool === "rect" || d.tool === "ellipse") {
        const px = Math.min(d.sx, endX),
          py = Math.min(d.sy, endY);
        const pw = Math.abs(endX - d.sx),
          ph = Math.abs(endY - d.sy);
        if (pw >= 8 && ph >= 8) {
          shape = {
            kind: d.tool,
            x: norm((px - rect.left) / rect.width),
            y: norm((py - rect.top) / rect.height),
            w: Math.round((pw / rect.width) * 1000000) / 1000000,
            h: Math.round((ph / rect.height) * 1000000) / 1000000,
          };
        }
      } else if (d.tool === "arrow") {
        if (Math.hypot(endX - d.sx, endY - d.sy) >= 12) {
          shape = {
            kind: "arrow",
            x1: norm((d.sx - rect.left) / rect.width),
            y1: norm((d.sy - rect.top) / rect.height),
            x2: norm((endX - rect.left) / rect.width),
            y2: norm((endY - rect.top) / rect.height),
          };
        }
      } else if (d.tool === "freehand") {
        if (d.rawPoints.length >= 3) {
          const smoothPts = smoothFreehandPoints(d.rawPoints).slice(0, 120);
          shape = {
            kind: "freehand",
            points: smoothPts.map(function (pt) {
              return [norm((pt[0] - rect.left) / rect.width), norm((pt[1] - rect.top) / rect.height)];
            }),
          };
        }
      }
      scheduleRender();
      if (!shape) return;
      emit({
        type: "propose-anchor",
        anchor: {
          anchorType: "annotation_shape",
          anchorPayload: {
            color: state.color,
            container: target.fingerprint,
            shapes: [shape],
          },
        },
      });
    });
  }

  function handleSelectionCheck() {
    if (!state.enabled || !state.canAnnotate || state.tool !== "pointer") {
      hideSelPill();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideSelPill();
      return;
    }
    const range = sel.getRangeAt(0);
    if (isOwnNode(range.commonAncestorContainer)) {
      hideSelPill();
      return;
    }
    let exact = normText(sel.toString());
    if (exact.length < 2 || exact.length > 300) {
      hideSelPill();
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width < 2 && rect.height < 2) {
      hideSelPill();
      return;
    }
    const anchorEl =
      range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (!(anchorEl instanceof Element)) return;
    const sec = findSectionContextAtY(anchorEl, rect.top + scrollY());
    const map = collectTextMap(anchorEl.closest("details") || sec.root || document.body, false);
    const first = map.nodes.find((n) => range.intersectsNode(n.node));
    const last = map.nodes.findLast((n) => range.intersectsNode(n.node));
    if (!first || !last) {
      hideSelPill();
      return;
    }
    const start = first.at + (range.startContainer === first.node ? range.startOffset : 0);
    const end = last.at + (range.endContainer === last.node ? range.endOffset : last.node.length);
    // 从真正选中的范围提取前后文，保持与重定位时相同的分块和空白规则。
    exact = normText(map.content.slice(start, end));
    if (exact.length < 2 || exact.length > 300) {
      hideSelPill();
      return;
    }
    const context = quoteContext(map.content, start, end);
    pendingSelection = {
      ...capturePageState(sec.root),
      sectionY: orderAt(anchorEl, rect.top + scrollY()),
      color: state.color,
      exact: exact,
      prefix: context.prefix,
      suffix: context.suffix,
      sectionTitle: sec.sectionTitle,
      sectionIndex: sec.sectionIndex,
      detailsSummary: detailsSummaryOf(anchorEl),
    };
    selPill.style.left =
      Math.max(76, Math.min(window.innerWidth - 76, rect.left + rect.width / 2)) + "px";
    selPill.style.top = Math.max(44, rect.top - 8) + "px";
    selPill.style.display = "inline-flex";
  }

  // 跨 iframe 键盘快捷键转发：焦点位于汇报内时同样响应 ⌘Z / ⌘⇧Z / Backspace / Esc / Space 临时穿透 / 工具键 / [ ] / \ / 方向键微调
  window.addEventListener("keydown", function (e) {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      !state.enabled ||
      root?.querySelector("dialog[open]") ||
      document.querySelector("dialog[open]")
    )
      return;
    const el = document.activeElement;
    const shadowActive = root && root.activeElement;
    if (shadowActive && composer?.contains(shadowActive)) {
      return;
    }
    if (
      el &&
      (el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        (el instanceof HTMLElement && el.isContentEditable))
    ) {
      return;
    }
    const key = String(e.key || "").toLowerCase();
    if (
      e.code === "KeyH" &&
      !e.metaKey &&
      !e.altKey &&
      !e.ctrlKey &&
      !state.draftAnchor &&
      !drawing &&
      !dragging
    ) {
      host?.setAttribute("data-clean", "");
      return;
    }
    if (
      (e.code === "Space" || e.key === " ") &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      state.canAnnotate &&
      state.tool !== "pointer" &&
      !drawing &&
      !dragging
    ) {
      e.preventDefault();
      applySpacePan(true);
      return;
    }
    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === "[") {
        e.preventDefault();
        emit({ type: "shortcut", action: "prev-item" });
        return;
      }
      if (e.key === "]") {
        e.preventDefault();
        emit({ type: "shortcut", action: "next-item" });
        return;
      }
      if (e.key === String.fromCharCode(92)) {
        e.preventDefault();
        emit({ type: "shortcut", action: "toggle-collapse" });
        return;
      }
    }
    if (!state.canAnnotate) return;
    if ((e.metaKey || e.ctrlKey) && key === "z") {
      e.preventDefault();
      emit({ type: "shortcut", action: e.shiftKey ? "redo" : "undo" });
      return;
    }
    if ((e.metaKey || e.ctrlKey) && key === "y") {
      e.preventDefault();
      emit({ type: "shortcut", action: "redo" });
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (key === "escape") {
      drawing = null;
      emit({ type: "shortcut", action: "cancel" });
      scheduleRender();
      return;
    }
    if (key === "backspace" || key === "delete") {
      e.preventDefault();
      emit({ type: "shortcut", action: "delete-selected" });
      return;
    }
    const arrowMap: Record<string, "up" | "down" | "left" | "right"> = {
      arrowup: "up",
      arrowdown: "down",
      arrowleft: "left",
      arrowright: "right",
    };
    if (arrowMap[key]) {
      let hasEditableShape = Boolean(
        state.draftAnchor && state.draftAnchor.anchorType === "annotation_shape",
      );
      if (!hasEditableShape && state.tool === "pointer" && state.activeItemId) {
        for (let ai = 0; ai < state.items.length; ai++) {
          if (
            state.items[ai].id === state.activeItemId &&
            state.items[ai].anchorType === "annotation_shape"
          ) {
            hasEditableShape = true;
            break;
          }
        }
      }
      if (hasEditableShape) {
        e.preventDefault();
        emit({ type: "shortcut", action: `nudge:${arrowMap[key]}${e.shiftKey ? "-lg" : ""}` });
        return;
      }
    }
    const toolMap: Record<string, ReviewShortcutAction> = {
      v: "tool:pointer",
      r: "tool:rect",
      o: "tool:ellipse",
      a: "tool:arrow",
      p: "tool:freehand",
      m: "tool:pin",
    };
    if (toolMap[key]) {
      e.preventDefault();
      emit({ type: "shortcut", action: toolMap[key] });
    }
  });

  window.addEventListener("keyup", function (e) {
    if (e.code === "KeyH") host?.removeAttribute("data-clean");
    if (spacePanActive && (e.code === "Space" || e.key === " ")) {
      applySpacePan(false);
    }
  });

  window.addEventListener("blur", function () {
    host?.removeAttribute("data-clean");
    if (spacePanActive) applySpacePan(false);
  });

  // 选择范围由文档通知，覆盖鼠标、键盘和触摸选择。拖动期间不重复扫描章节。
  let selecting = false,
    selectionFrame = 0;
  function scheduleSelectionCheck() {
    if (!host?.isConnected || selecting || selectionFrame || !state.enabled) return;
    selectionFrame = requestAnimationFrame(function () {
      selectionFrame = 0;
      if (!selecting) handleSelectionCheck();
    });
  }
  document.addEventListener("selectionchange", scheduleSelectionCheck);
  document.addEventListener("mousedown", function (e) {
    if (e.target === host) return;
    selecting = true;
    hideSelPill();
  });
  document.addEventListener("mouseup", function () {
    if (!selecting) return;
    selecting = false;
    scheduleSelectionCheck();
  });
  window.addEventListener("blur", function () {
    selecting = false;
  });

  function canScrollHorizontally(startEl: EventTarget | null, dx: number) {
    let cur =
      startEl instanceof Element ? startEl : startEl instanceof Node ? startEl.parentElement : null;
    while (cur && cur !== document.documentElement && cur !== document.body) {
      if (cur.scrollWidth > cur.clientWidth + 2) {
        const ov = getComputedStyle(cur).overflowX;
        if (ov === "auto" || ov === "scroll") {
          if (dx > 0 && cur.scrollLeft + cur.clientWidth < cur.scrollWidth - 1) return true;
          if (dx < 0 && cur.scrollLeft > 1) return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  // 窄屏悬浮审阅模式下：将触控板横向滑动与 Shift+滚轮转发给父页横向平移 1:1 汇报画布，
  // 若指针位于内部横向可滚表格上方则优先滚动表格本身。
  window.addEventListener(
    "wheel",
    function (e) {
      if (!state.floatingDrawer || e.defaultPrevented || e.ctrlKey || e.metaKey) return;
      let dx = e.deltaX;
      if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        dx = e.deltaY;
      }
      if (!dx) return;
      if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(dx) * 1.15) return;
      if (canScrollHorizontally(e.target, dx)) return;
      e.preventDefault();
      emit({ type: "pan-x", deltaX: Math.round(dx) });
    },
    { passive: false },
  );

  window.addEventListener(
    "scroll",
    function (e) {
      hideSelPill();
      hideTooltip();
      const t = e && e.target;
      if (t && t !== window && t !== document && t !== document.documentElement && t !== document.body) {
        scheduleRender();
      }
    },
    true,
  );
  window.addEventListener("resize", scheduleRender);

  function sync(cmd: Extract<ReviewParentCommand, { type: "sync-state" }>) {
    const theme = cmd.theme;
    if (!themeReady && theme) {
      themeRoles.forEach(function (role) {
        const value = theme[role];
        if (value) host.style.setProperty("--" + role, value, "important");
      });
      themeReady = true;
    }
    state.enabled = Boolean(cmd.enabled);
    state.canAnnotate = Boolean(cmd.canAnnotate);
    state.showMarks = cmd.showMarks !== false;
    state.currentOnly = cmd.currentOnly === true;
    state.floatingDrawer = Boolean(cmd.floatingDrawer);
    state.drawerCollapsed = Boolean(cmd.drawerCollapsed);
    if (!state.drawerCollapsed) hideTooltip();
    state.tool = cmd.tool || "pointer";
    state.color = cmd.color || "danger";
    state.currentItemId = cmd.currentItemId || null;
    state.activeItemId = cmd.activeItemId || null;
    state.hoveredItemId = cmd.hoveredItemId || null;
    state.selectedShapeIndex =
      typeof cmd.selectedShapeIndex === "number" ? cmd.selectedShapeIndex : null;
    state.items = Array.isArray(cmd.items) ? cmd.items : [];
    state.draftAnchor = cmd.draftAnchor || null;
    if (typeof cmd.draftBody === "string") state.draftBody = cmd.draftBody;
    state.submittingDraft = Boolean(cmd.submittingDraft);
    if (!state.canAnnotate || state.tool === "pointer") {
      drawing = null;
      spacePanActive = false;
    }
    if (!state.enabled) {
      dragging = null;
      spacePanActive = false;
    }
    scheduleRender();
  }
  return {
    ensureLayer,
    scheduleRender,
    layer: () => root,
    focusItem,
    nudgeSelected,
    applySpacePan,
    sync,
    setVisibleArea: (cmd: { left: number; width: number }) => composer.setVisibleArea(cmd),
    peek: (active: boolean) => host.toggleAttribute("data-clean", active),
  };
}
