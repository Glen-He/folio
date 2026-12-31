"use client";

import { autoUpdate, computePosition, flip, offset, shift, size } from "@floating-ui/dom";
import { useLayoutEffect, useRef, type RefObject } from "react";

const GAP = 8;

/** 操作栏随正文选区移动。菜单始终在整条工具栏上方，换行时也不遮挡其他工具。 */
export function useDockPosition(
  anchor: RefObject<HTMLElement | null>,
  open: boolean,
  align: "center" | "end" | "spotlight" = "center",
) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const reference = anchor.current;
    const node = panel.current;
    if (!open || !reference || !node) return;

    const spotlight = align === "spotlight";
    const dock = spotlight
      ? reference.closest(".reading-tools")?.querySelector(".presenter-dock")
      : reference.closest(".presenter-dock, .review-toolbar");
    let revision = 0;
    function update() {
      if (!reference || !node) return;
      const current = ++revision;
      const dockTop = dock?.getBoundingClientRect().top;
      const padding = {
        top: GAP,
        left: GAP,
        right: GAP,
        bottom: GAP + (spotlight && dockTop !== undefined ? window.innerHeight - dockTop : 0),
      };
      const gap = spotlight || dockTop === undefined
        ? GAP
        : GAP + reference.getBoundingClientRect().top - dockTop;
      void computePosition(reference, node, {
        strategy: spotlight ? "fixed" : "absolute",
        placement: align === "center" ? "top" : "top-end",
        middleware: [
          offset(gap),
          spotlight && flip({
            padding,
            crossAxis: false,
            fallbackPlacements: ["bottom-end", "right-start", "left-start"],
            fallbackStrategy: "initialPlacement",
          }),
          shift({ padding, crossAxis: spotlight }),
          !spotlight && size({
            padding,
            apply({ availableHeight }) {
              if (revision === current) node.style.maxHeight = Math.max(0, availableHeight) + "px";
            },
          }),
        ],
      }).then(({ x, y }) => {
        if (revision !== current) return;
        node.style.left = x + "px";
        node.style.top = y + "px";
        if (spotlight) node.toggleAttribute("data-hint-below", y < node.offsetHeight + GAP);
        node.dataset.positioned = "";
      });
    }
    // 选区由沙箱正文滚动与拖拽驱动，位置改变时宿主窗口本身并不滚动。
    const stop = autoUpdate(reference, node, update, { layoutShift: !spotlight });
    const movement = spotlight ? new MutationObserver(update) : null;
    movement?.observe(reference, { attributes: true, attributeFilter: ["style"] });
    const observer = dock && new ResizeObserver(update);
    if (dock && observer) observer.observe(dock);
    return () => {
      revision++;
      stop();
      movement?.disconnect();
      observer?.disconnect();
    };
  }, [anchor, open, align]);
  return panel;
}
