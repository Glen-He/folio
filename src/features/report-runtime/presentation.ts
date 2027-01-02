
import type { ReviewIframeEvent } from "@/features/report-protocol/review-event";
import { docRectOf, closestTarget, isOwnNode, scrollX, scrollY } from "./document-geometry";
import type { createReading } from "./reading";
export function createPresentation(
  emit: (event: ReviewIframeEvent) => void,
  reading: ReturnType<typeof createReading>,
  layer: () => ShadowRoot | undefined,
) {
  const { rememberPosition } = reading;
  // 演讲模式桥接：仅在启用演示/聚焦/激光追踪时低开销同步坐标、滚动、聚焦模块探测与卡片翻页。
  const presentState = {
    active: false,
    trackPointer: false,
    trackScroll: false,
    ptrRaf: 0,
    scrRaf: 0,
    lastPtr: null as { x: number; y: number; altKey: boolean; shiftKey: boolean } | null,
  };
  function presentCards() {
    const cards = Array.from(
      document.querySelectorAll(".page > .card, .wrap > .card, main > .card"),
    ).filter(function (c) {
      return !c.hasAttribute("hidden") && c.getBoundingClientRect().height > 20;
    });
    if (cards.length) return cards;
    return reading.headings.map(function (h) {
      return h.el;
    });
  }
  // 平滑滚动期间按目标卡片继续翻页，避免途经的卡片反复改写页码和按钮状态。
  let pendingCard: { node: Element; top: number } | null = null;
  function currentCardIndex(cards: Element[]) {
    const y = scrollY();
    if (pendingCard) {
      const target = cards.indexOf(pendingCard.node);
      if (target >= 0 && Math.abs(y - pendingCard.top) > 1) return target;
      pendingCard = null;
    }
    if (y <= 10) return 0;
    if (y + innerHeight >= document.documentElement.scrollHeight - 2) return cards.length - 1;
    let cur = 0;
    const threshold = Math.min(120, innerHeight * 0.18);
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].getBoundingClientRect().top <= threshold) cur = i;
      else break;
    }
    return cur;
  }
  function emitPresentCards() {
    const cards = presentCards();
    if (!cards.length) {
      emit({ type: "presentation-cards", current: 0, total: 0 });
      return;
    }
    emit({ type: "presentation-cards", current: currentCardIndex(cards), total: cards.length });
  }
  function stepPresentCard(delta: number | undefined, index?: number) {
    const cards = presentCards();
    if (!cards.length) return;
    const cur = currentCardIndex(cards);
    let next = index !== undefined && Number.isInteger(index) ? index : cur + (delta || 0);
    next = Math.max(0, Math.min(cards.length - 1, next));
    const limit = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const targetTop = Math.min(limit, Math.max(0, docRectOf(cards[next]).top - 26));
    const distance = Math.abs(targetTop - scrollY());
    if (!pendingCard && distance >= 160) rememberPosition();
    const smooth = distance > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pendingCard = smooth ? { node: cards[next], top: targetTop } : null;
    window.scrollTo({ top: targetTop, behavior: smooth ? "smooth" : "instant" });
    emit({ type: "presentation-cards", current: next, total: cards.length });
  }
  function releaseCardTarget() {
    if (!pendingCard) return;
    pendingCard = null;
    if (presentState.active) emitPresentCards();
  }
  document.addEventListener("scrollend", releaseCardTarget);
  window.addEventListener("wheel", releaseCardTarget, { passive: true });
  window.addEventListener("touchmove", releaseCardTarget, { passive: true });
  window.addEventListener("resize", releaseCardTarget);
  function probeFocusTarget(x: number, y: number, commit: boolean) {
    const list = document.elementsFromPoint(x, y);
    const selectors = [
      ".viewer-layout",
      ".view-layout",
      ".v3d",
      ".chart",
      ".table-wrap",
      "figure",
      ".metrics",
      ".report-work-summary",
      ".panel",
      ".explanation",
      "details",
      ".card",
    ];
    let found = null;
    for (let s = 0; s < selectors.length && !found; s++) {
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (!el || isOwnNode(el) || el.closest("dialog,[data-viewer-header]")) continue;
        const match = el.closest(selectors[s]);
        if (!match || isOwnNode(match) || match.closest("dialog,[data-viewer-header]")) continue;
        const r = match.getBoundingClientRect();
        if (r.width >= 48 && r.height >= 32 && r.bottom > 0 && r.top < innerHeight) {
          found = r;
          break;
        }
      }
    }
    const pad = 6;
    emit({
      type: "focus-target",
      commit: commit,
      rect: found
        ? {
            left: Math.max(0, Math.round(found.left - pad)),
            top: Math.max(0, Math.round(found.top - pad)),
            right: Math.min(innerWidth, Math.round(found.right + pad)),
            bottom: Math.min(innerHeight, Math.round(found.bottom + pad)),
          }
        : null,
      scrollX: Math.round(scrollX()),
      scrollY: Math.round(scrollY()),
    });
  }
  function setPresentation(active: boolean, trackPointer: boolean, trackScroll: boolean) {
    presentState.active = !!active;
    if (!active) pendingCard = null;
    presentState.trackPointer = !!trackPointer;
    presentState.trackScroll = !!trackScroll;
    if (presentState.active) document.documentElement.setAttribute("data-viewer-presenting", "");
    else document.documentElement.removeAttribute("data-viewer-presenting");
    emit({ type: "present-scroll", x: Math.round(scrollX()), y: Math.round(scrollY()) });
    if (presentState.active) emitPresentCards();
  }
  window.addEventListener(
    "pointermove",
    function (e) {
      if (!presentState.trackPointer) return;
      presentState.lastPtr = { x: e.clientX, y: e.clientY, altKey: e.altKey, shiftKey: e.shiftKey };
      if (presentState.ptrRaf) return;
      presentState.ptrRaf = requestAnimationFrame(function () {
        presentState.ptrRaf = 0;
        if (presentState.lastPtr && presentState.trackPointer)
          emit({ type: "present-pointer", ...presentState.lastPtr });
      });
    },
    { passive: true },
  );
  window.addEventListener(
    "scroll",
    function () {
      if (!presentState.trackScroll && !presentState.active) return;
      if (presentState.scrRaf) return;
      presentState.scrRaf = requestAnimationFrame(function () {
        presentState.scrRaf = 0;
        if (presentState.trackScroll)
          emit({ type: "present-scroll", x: Math.round(scrollX()), y: Math.round(scrollY()) });
        if (presentState.active) emitPresentCards();
      });
    },
    { passive: true },
  );
  function forwardPresentKey(e: KeyboardEvent, kind: "down" | "up") {
    if (!presentState.active || e.isComposing || e.defaultPrevented || layer()?.activeElement) return;
    if (
      closestTarget(e.target, "input,textarea,select,[contenteditable]") ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = e.key;
    if (kind === "up" && k !== "Alt") return;
    if (
      kind === "down" &&
      ![
        "Escape",
        "ArrowLeft",
        "ArrowRight",
        "PageUp",
        "PageDown",
        "Alt",
        "[",
        "]",
        "?",
        "/",
        "v",
        "V",
        "l",
        "L",
        "p",
        "P",
        "s",
        "S",
        "e",
        "E",
        "b",
        "B",
        "f",
        "F",
        "z",
        "Z",
      ].includes(k)
    )
      return;
    if (
      kind === "down" &&
      ["ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(k) &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey
    )
      e.preventDefault();
    emit({
      type: "present-key",
      key: k,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      kind: kind,
    });
  }
  window.addEventListener("keydown", function (e) {
    forwardPresentKey(e, "down");
  });
  window.addEventListener("keyup", function (e) {
    forwardPresentKey(e, "up");
  });

  return { stepPresentCard, releaseCardTarget, probeFocusTarget, setPresentation };
}
