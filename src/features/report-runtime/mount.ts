import type { ReviewIframeEvent } from "@/features/report-protocol/review-event";
import type { Delta, LayerState } from "@/features/report-protocol/overlay-sync";
import { createReading } from "./reading";
import { createPresentation } from "./presentation";
import { header } from "./header";
import { REPORT_MESSAGE } from "@/features/report-protocol/report-bridge-protocol";

import { createReviewLayer } from "./review-layer";
import { createCameraRestorer } from "./camera";
import { resolveSectionAnchor } from "./anchors";
import { isOwnNode, scrollY, docRectOf } from "./document-geometry";
import type {
  ReviewParentCommand,
} from "@/features/report-protocol/report-review-protocol";
/**
 * 注入到 frame 模式报告 iframe 内的独立审阅桥接脚本：
 * - 运行于无 allow-same-origin 沙箱，不接触主站 Cookie 或 API；
 * - 矢量层与编号徽标采用文档流绝对定位坐标系（挂载于 documentElement），由浏览器合成线程原生同步滚动，零延迟零拖影；
 * - 分层抗改版锚定：同一折叠 <details> 内部跟折叠项、同一卡片内跟所属 .card（__card__）、跨卡片/页边用全页舞台（__page__），均允许自由跨区拖动；
 * - 科研汇报联动：绘制在 3Dmol 视图或分页表格内时自动捕获 3D 相机视角与页码，点击右侧批注按「翻页 → 展开折叠行 → 还原 3D 视角 → 定位」自动复原现场；
 * - 跨 iframe 快捷键同步：焦点落在汇报内时同样支持 ⌘Z / ⌘⇧Z / Delete / Esc / V R O A P M；
 * - 审阅面板关闭时立即隐藏宿主并清除捕获态，绝不拦截正文任何点击事件。
 */
export function mount(bridgeToken: string) {
  header(bridgeToken);
  if (window.parent === window) return;
  const post = window.parent.postMessage.bind(window.parent);
  const EVT = REPORT_MESSAGE.reviewEvent;
  const CMD = REPORT_MESSAGE.reviewCommand;

  let initialized = false;
  const state: LayerState = {
    enabled: false,
    canAnnotate: false,
    showMarks: true,
    currentOnly: false,
    floatingDrawer: false,
    drawerCollapsed: false,
    tool: "pointer",
    color: "danger",
    currentItemId: null,
    activeItemId: null,
    hoveredItemId: null,
    selectedShapeIndex: null,
    items: [],
    draftAnchor: null,
    draftBody: "",
    submittingDraft: false,
  };
  function emit(payload: ReviewIframeEvent) {
    const msg = { [EVT]: { ...payload, bridgeToken } };
    try {
      post(msg, "*");
    } catch {}
  }

  let readingStarted = false;
  const cameras = createCameraRestorer(() => state.enabled);

  const { clearCameraRestores } = cameras;
  const layer = (): ShadowRoot | undefined => review.layer();
  const scheduleRender = (): void => review.scheduleRender();
  const reading = createReading({
    emit,
    reviewEnabled: () => state.enabled,
    layer,
    ready: () => initialized,
    scheduleRender,
    cameras,
  });
  const {
    scheduleReading,
    sendSections,
    rememberPosition,
    issueNodes,
    runPreflight,
    jumpElement,
    openRecord,
    revealSearch,
    resetSection,
    enteredReading,
    returnToReading,
  } = reading;
  const { stepPresentCard, releaseCardTarget, probeFocusTarget, setPresentation } = createPresentation(
    emit,
    reading,
    layer,
  );

  const review = createReviewLayer(state, emit, reading, cameras);
  const { ensureLayer, applySpacePan, focusItem, nudgeSelected } = review;
  window.addEventListener(
    "message",
    function (event: MessageEvent<{ [CMD]?: ReviewParentCommand | Delta }>) {
      if (!event.isTrusted || event.source !== window.parent) return;
      const incoming = event.data?.[CMD];
      if (!incoming || typeof incoming !== "object") return;
      if (incoming.type === "patch-state" && !readingStarted) return;
      const cmd: ReviewParentCommand =
        incoming.type === "patch-state"
          ? { ...state, ...incoming.changes, type: "sync-state" }
          : incoming;
      ensureLayer();
      if (cmd.type === "visible-area") {
        review.setVisibleArea(cmd);
      } else if (cmd.type === "sync-state") {
        // 汇报可能早于父页监听器加载完成，进入审阅时重新读取当前章节。
        const firstSync = !readingStarted;
        readingStarted = true;
        if (firstSync || (cmd.enabled && !state.enabled)) sendSections();
        // 服务端直出 iframe 后，父页可能错过初始化消息。首次同步时补发一次。
        if (firstSync && initialized) emit({ type: "ready" });
        if (state.enabled && !cmd.enabled) clearCameraRestores();

        review.sync(cmd);
      } else if (cmd.type === "peek-original") {
        review.peek(cmd.active);
      } else if (cmd.type === "set-space-pan") {
        applySpacePan(Boolean(cmd.active));
      } else if (cmd.type === "focus-item" && typeof cmd.itemId === "string") {
        focusItem(cmd.itemId);
      } else if (
        cmd.type === "nudge-selected" &&
        typeof cmd.dxPx === "number" &&
        typeof cmd.dyPx === "number"
      ) {
        nudgeSelected(cmd.dxPx, cmd.dyPx);
      } else if (cmd.type === "locate-issue") {
        const target = issueNodes.get(cmd.key);
        if (target) {
          rememberPosition();
          jumpElement(target);
        }
      } else if (cmd.type === "find-page") {
        reading.sendPage(cmd.page);
      } else if (cmd.type === "open-entry") {
        if (!openRecord(cmd.id)) emit({ type: "source-missing" });
      } else if (cmd.type === "preflight") {
        runPreflight();
      } else if (cmd.type === "open-source" && typeof cmd.id === "string" && cmd.id.length <= 160) {
        // 已发布的旧汇报只能通过现有来源按钮打开。升级共享脚本后优先直接打开模板。
        const source = document.getElementById(cmd.id);
        if (!source?.matches("template[data-report-source]")) {
          emit({ type: "source-missing" });
          return;
        }
        if (window.reportUI?.openSource?.(cmd.id)) return;
        const control = Array.from(
          document.querySelectorAll("button[data-source-key],button[data-source-url]"),
        ).find(function (b) {
          return (
            b instanceof HTMLButtonElement &&
            (b.dataset.sourceKey === cmd.id ||
              (source.dataset.sourceUrl && b.dataset.sourceUrl === source.dataset.sourceUrl))
          );
        });
        if (control instanceof HTMLButtonElement) control.click();
        if (!document.querySelector("dialog.report-source-dialog[open]"))
          emit({ type: "source-missing" });
      } else if (cmd.type === "find-text" && typeof cmd.text === "string" && cmd.text.length <= 120) {
        revealSearch(cmd.text, cmd.step, cmd.interactive, cmd.hit);
      } else if (cmd.type === "reset-section") {
        resetSection(cmd.sectionIndex);
      } else if (cmd.type === "watch-reading-entry") {
        window.addEventListener("pointermove", enteredReading, {
          capture: true,
          once: true,
          passive: true,
        });
      } else if (cmd.type === "return-position") {
        returnToReading();
      } else if (cmd.type === "scroll-top") {
        if (scrollY() >= 160) rememberPosition();
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        });
        scheduleReading();
      } else if (cmd.type === "resume-position") {
        reading.resume(cmd.position, cmd.recordReturn);
      } else if (cmd.type === "scroll-section") {
        releaseCardTarget();
        const el = resolveSectionAnchor({
          sectionIndex: cmd.sectionIndex,
          sectionTitle: cmd.sectionTitle,
        });
        if (el) {
          const r = docRectOf(el);
          const targetTop = Math.max(0, r.top - 28);
          if (Math.abs(targetTop - scrollY()) >= 160) rememberPosition();
          window.scrollTo({
            top: targetTop,
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
          });
        }
      } else if (cmd.type === "set-presentation") {
        setPresentation(cmd.active, cmd.trackPointer, cmd.trackScroll);
      } else if (cmd.type === "scroll-by") {
        releaseCardTarget();
        if (Number.isFinite(cmd.dx) && Number.isFinite(cmd.dy))
          window.scrollBy({ left: cmd.dx, top: cmd.dy, behavior: "instant" });
      } else if (cmd.type === "probe-focus-target") {
        if (Number.isFinite(cmd.x) && Number.isFinite(cmd.y) && typeof cmd.commit === "boolean")
          probeFocusTarget(cmd.x, cmd.y, cmd.commit);
      } else if (cmd.type === "step-card") {
        stepPresentCard(cmd.delta, cmd.index);
      }
    },
  );

  function initObservers() {
    initialized = true;
    ensureLayer();
    sendSections();
    if (typeof ResizeObserver === "function" && document.body) {
      new ResizeObserver(scheduleRender).observe(document.body);
    }
    if (typeof MutationObserver === "function" && document.body) {
      new MutationObserver(function (records) {
        for (let i = 0; i < records.length; i++) {
          if (!isOwnNode(records[i].target)) {
            scheduleRender();
            return;
          }
        }
      }).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["open", "class", "style"],
        childList: true,
      });
    }
    emit({ type: "ready" });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initObservers);
  } else {
    initObservers();
  }
  window.addEventListener("load", function () {
    sendSections();
    scheduleRender();
    emit({ type: "ready" });
  });
}
