// 滚轮归指针所在的最内层。列表内保留原生惯性，标题、底栏和展开的触发器转交给同一层的滚动区。
export function bindScrollBoundary(layer: HTMLElement, viewport = layer) {
  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || event.metaKey) return;
    event.stopPropagation();
    if (event.defaultPrevented) return;
    const target = event.target;
    const area = target instanceof HTMLTextAreaElement ? target : viewport;
    const max = area.scrollHeight - area.clientHeight;
    const delta = event.deltaY;
    if (
      event.shiftKey ||
      !delta ||
      max <= 0 ||
      (delta < 0 ? area.scrollTop <= 0 : area.scrollTop >= max - 0.5)
    ) {
      event.preventDefault();
      return;
    }
    if (target instanceof Node && area.contains(target)) return;
    event.preventDefault();
    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? area.clientHeight
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? parseFloat(getComputedStyle(area).lineHeight) || 16
          : 1;
    area.scrollTop += delta * unit;
  }
  layer.addEventListener("wheel", onWheel, { passive: false });
  return () => layer.removeEventListener("wheel", onWheel);
}
