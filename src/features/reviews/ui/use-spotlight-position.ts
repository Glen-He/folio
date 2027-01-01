"use client";

import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
} from "@floating-ui/dom";
import { useLayoutEffect, useRef, type RefObject } from "react";

const GAP = 8;

/** 操作栏跟随沙箱内选区移动，并避开底部演讲栏。 */
export function useSpotlightPosition(
  anchor: RefObject<HTMLElement | null>,
  open: boolean,
) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const reference = anchor.current;
    const node = panel.current;
    if (!open || !reference || !node) return;

    const dock = reference
      .closest(".reading-tools")
      ?.querySelector(".presenter-dock");
    let revision = 0;
    function update() {
      if (!reference || !node) return;
      const current = ++revision;
      const dockTop = dock?.getBoundingClientRect().top;
      const padding = {
        top: GAP,
        left: GAP,
        right: GAP,
        bottom:
          GAP + (dockTop !== undefined ? window.innerHeight - dockTop : 0),
      };
      void computePosition(reference, node, {
        strategy: "fixed",
        placement: "top-end",
        middleware: [
          offset(GAP),
          flip({
            padding,
            crossAxis: false,
            fallbackPlacements: ["bottom-end", "right-start", "left-start"],
            fallbackStrategy: "initialPlacement",
          }),
          shift({ padding, crossAxis: true }),
        ],
      }).then(({ x, y }) => {
        if (revision !== current) return;
        node.style.left = x + "px";
        node.style.top = y + "px";
        node.dataset.positioned = "";
      });
    }
    // 选区由沙箱正文滚动与拖拽驱动，位置改变时宿主窗口本身并不滚动。
    const stop = autoUpdate(reference, node, update, { layoutShift: false });
    const movement = new MutationObserver(update);
    movement.observe(reference, {
      attributes: true,
      attributeFilter: ["style"],
    });
    const observer = dock && new ResizeObserver(update);
    if (dock && observer) observer.observe(dock);
    return () => {
      revision++;
      stop();
      movement.disconnect();
      observer?.disconnect();
    };
  }, [anchor, open]);
  return panel;
}
