export function closestTarget(target: EventTarget | null, selector: string) {
  return target instanceof Element ? target.closest(selector) : null;
}
export function normText(s: unknown) {
  return String(s || "")
    .replace(/\s+/g, " ")
    .trim();
}

export function scrollX() {
  return window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
}

export function scrollY() {
  return window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
}

export function docRectOf(el: Element) {
  const r = el.getBoundingClientRect();
  const sx = scrollX(),
    sy = scrollY();
  return {
    left: r.left + sx,
    top: r.top + sy,
    right: r.right + sx,
    bottom: r.bottom + sy,
    width: r.width,
    height: r.height,
  };
}

export function isOwnNode(node: EventTarget | null) {
  const el = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
  if (!el) return false;
  return Boolean(el.closest("[data-viewer-review-layer],[data-viewer-header]"));
}
