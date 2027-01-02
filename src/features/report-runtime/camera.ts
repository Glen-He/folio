import { normText } from "./document-geometry";
import type { AnnotationShapePayload } from "@/features/report-protocol/report-review-protocol";
type Fingerprint = AnnotationShapePayload["container"];
export type Camera = Pick<Fingerprint, "cameraView" | "viewerIndex" | "viewerId" | "cameraMode">;
/** 查找元素链路或容器内登记的 3Dmol GLViewer 实例。 */
export function find3DmolViewerForNode(el: Element | null) {
  const reg = window.__viewer3DmolRegistry;
  if (!reg || !el) return null;
  let cur = el.nodeType === 1 ? el : el.parentElement;
  while (cur && cur !== document.documentElement) {
    const hit = reg.get(cur);
    if (hit && typeof hit.getView === "function") return { node: cur, viewer: hit };
    cur = cur.parentElement;
  }
  return null;
}

// 标识与序号均限于锚点所在区域，绝不跨卡猜测另一个视图。
export function viewerNodes(scope: Element | Document) {
  const reg = window.__viewer3DmolRegistry;
  if (!scope || !reg) return [];
  return (scope instanceof Element ? [scope] : [])
    .concat(Array.from(scope.querySelectorAll("div,canvas,section")))
    .filter(function (node) {
      return reg.has(node);
    });
}
function cameraButtons(node: Element, scope: Element) {
  for (let el: Element | null = node; el && scope.contains(el); el = el.parentElement) {
    const buttons = el.querySelectorAll<HTMLButtonElement>(
      ".camera-tools button[aria-pressed],button[data-kind=camera][aria-pressed]",
    );
    if (buttons.length) return Array.from(buttons);
  }
  return [];
}
function modeKey(btn: HTMLElement) {
  return btn.dataset.mode || btn.dataset.view || btn.id || normText(btn.textContent);
}

function readViewerView(viewer: { getView(): number[] }) {
  if (!viewer || typeof viewer.getView !== "function") return undefined;
  try {
    const view = viewer.getView();
    if (!Array.isArray(view) || view.length !== 8) return undefined;
    const clean = [];
    for (let i = 0; i < 8; i++) {
      const n = Number(view[i]);
      if (!isFinite(n)) return undefined;
      clean.push(Math.round(n * 10000) / 10000);
    }
    return clean;
  } catch {
    return undefined;
  }
}

export function captureCamera(startEl: Element | null, endEl: Element | null, scope: Element): Camera {
  const hit = find3DmolViewerForNode(startEl) || find3DmolViewerForNode(endEl);
  if (!hit || !scope || !scope.contains(hit.node) || hit.node.getAttribute("data-ready") === "false")
    return {};
  const view = readViewerView(hit.viewer);
  if (!view) return {};
  const camera: Camera = { cameraView: view, viewerIndex: viewerNodes(scope).indexOf(hit.node) };
  if (hit.node.id) camera.viewerId = hit.node.id;
  const active = cameraButtons(hit.node, scope).find(function (btn) {
    return btn.getAttribute("aria-pressed") === "true";
  });
  if (active) camera.cameraMode = modeKey(active);
  return camera;
}

export function parsePagerSpan(bar: Element) {
  if (!bar) return null;
  const spans = bar.querySelectorAll("span");
  for (let i = 0; i < spans.length; i++) {
    const m = normText(spans[i].textContent).match(/^(\d+)\s*\/\s*(\d+)$/);
    if (m) {
      return { page: parseInt(m[1], 10), total: parseInt(m[2], 10) };
    }
  }
  return null;
}

export function capturePageState(cardEl: Element | null) {
  if (!cardEl || !cardEl.querySelectorAll) return null;
  const bars = cardEl.querySelectorAll(".pages, .catalog-pages");
  for (let i = 0; i < bars.length; i++) {
    const r = bars[i].getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const parsed = parsePagerSpan(bars[i]);
    if (parsed && parsed.total >= 2 && parsed.page >= 1) {
      return { pageNumber: parsed.page, pagerIndex: i };
    }
  }
  return null;
}

export function restorePageState(
  cardEl: Element,
  pageNumber: number | undefined,
  pagerIndex: number | undefined,
) {
  if (!cardEl || !pageNumber || pageNumber < 1 || !cardEl.querySelectorAll) return false;
  const bars = cardEl.querySelectorAll(".pages, .catalog-pages");
  let bar = bars[pagerIndex || 0] || bars[0];
  if (!bar) return false;
  const parsed = parsePagerSpan(bar);
  if (!parsed || parsed.page === pageNumber || pageNumber > parsed.total) return false;
  let buttons = bar.querySelectorAll("button");
  if (buttons.length < 2) return false;
  let prevBtn = buttons[0];
  let nextBtn = buttons[buttons.length - 1];
  let guard = 0;
  while (guard < Math.min(200, parsed.total)) {
    const cur = parsePagerSpan(bar);
    if (!cur || cur.page === pageNumber) break;
    const btn = cur.page < pageNumber ? nextBtn : prevBtn;
    if (!btn || btn.disabled) break;
    btn.click();
    bar = cardEl.querySelectorAll(".pages, .catalog-pages")[pagerIndex || 0] || bar;
    const result = parsePagerSpan(bar);
    if (!result || result.page === cur.page) break;
    buttons = bar.querySelectorAll("button");
    prevBtn = buttons[0];
    nextBtn = buttons[buttons.length - 1];
    guard++;
  }
  return guard > 0;
}

export function createCameraRestorer(enabled: () => boolean) {
  const pendingCameras = new Set<() => boolean>();
  let cameraObserver: MutationObserver | null = null,
    cameraFrame = 0;
  // 只在有待恢复的视角时观察模型就绪、模式和实例更换。多个画布共用一次布局读取。
  function clearCameraRestores() {
    pendingCameras.clear();
    cameraObserver?.disconnect();
    window.removeEventListener("viewer-camera-registered", scheduleCameraRestores);
    cancelAnimationFrame(cameraFrame);
    cameraFrame = 0;
  }
  function scheduleCameraRestores() {
    if (!pendingCameras.size || cameraFrame) return;
    cameraFrame = requestAnimationFrame(function () {
      cameraFrame = 0;
      pendingCameras.forEach(function (apply) {
        if (apply()) pendingCameras.delete(apply);
      });
      if (!pendingCameras.size) clearCameraRestores();
    });
  }

  function restoreCameraViewIn(scope: Element, fp: Camera, returning?: boolean) {
    if (!Array.isArray(fp.cameraView) || fp.cameraView.length !== 8 || !scope) return;
    const view = fp.cameraView;
    let switched = false;
    function applyIfReady() {
      const nodes = viewerNodes(scope);
      const node = fp.viewerId
        ? nodes.find(function (el) {
            return el.id === fp.viewerId;
          })
        : nodes[fp.viewerIndex || 0];
      if (!node) {
        // 长列表可能已释放 WebGL 实例。仅唤醒当前展开条目的定格图。
        if (!switched && scope.tagName === "DETAILS") {
          const frozen = scope.querySelector(".frozen-stage");
          const wake =
            frozen &&
            cameraButtons(frozen, scope).find(function (btn) {
              return fp.cameraMode
                ? modeKey(btn) === fp.cameraMode
                : btn.getAttribute("aria-pressed") === "true";
            });
          if (wake && !wake.disabled) {
            switched = true;
            wake.click();
          }
        }
        return false;
      }
      if (node.getAttribute("data-ready") === "false") return false;
      if (fp.cameraMode) {
        const target = cameraButtons(node, scope).find(function (btn) {
          return modeKey(btn) === fp.cameraMode;
        });
        if (!target || target.disabled) return false;
        if (target.getAttribute("aria-pressed") !== "true") {
          if (!switched) {
            switched = true;
            target.click();
          }
          return false;
        }
      }
      // 切换模式可能重建画布，下一轮重新取实例，等待新模型完成默认取景。
      const viewer = window.__viewer3DmolRegistry?.get(node);
      if (!viewer || typeof viewer.setView !== "function") return false;
      try {
        viewer.setView(view.slice());
        if (typeof viewer.render === "function") viewer.render();
        return true;
      } catch {
        return false;
      }
    }
    if (!scope.isConnected || (!enabled() && !returning)) return;
    if (!pendingCameras.size) {
      cameraObserver ??= new MutationObserver(scheduleCameraRestores);
      cameraObserver.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-ready", "aria-pressed", "disabled"],
      });
      window.addEventListener("viewer-camera-registered", scheduleCameraRestores);
    }
    pendingCameras.add(function () {
      return !scope.isConnected || (!enabled() && !returning) || applyIfReady();
    });
    scheduleCameraRestores();
  }

  return { clearCameraRestores, restoreCameraViewIn };
}
