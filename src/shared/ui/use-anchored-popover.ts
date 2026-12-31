"use client";

import { autoUpdate, computePosition, flip, offset, shift, size } from "@floating-ui/dom";
import { useEffectEvent, useLayoutEffect, type RefObject } from "react";
import { bindScrollBoundary } from "./scroll-boundary";

const EDGE = 8;

/** 锚定浮层根据触发器、可见视口和内容尺寸自动换边，滚动仅作用于本层。 */
export function useAnchoredPopover(
  anchor: HTMLElement | RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  open: boolean,
  {
    align = "start",
    matchWidth = false,
    gap = 6,
    scrollRef,
    onPosition,
  }: {
    align?: "start" | "center" | "end";
    matchWidth?: boolean;
    gap?: number;
    scrollRef?: RefObject<HTMLElement | null>;
    onPosition?: () => void;
  } = {},
) {
  const positioned = useEffectEvent(() => onPosition?.());
  useLayoutEffect(() => {
    const trigger = anchor instanceof HTMLElement ? anchor : anchor.current;
    const node = panel.current;
    if (!open || !trigger || !node) return;
    const strategy = getComputedStyle(node).position === "fixed" ? "fixed" : "absolute";
    const viewport = scrollRef?.current ?? node;
    const releasePanel = bindScrollBoundary(node, viewport);
    const releaseTrigger = bindScrollBoundary(trigger, viewport);
    let revision = 0;
    const stop = autoUpdate(trigger, node, () => {
      const current = ++revision;
      void computePosition(trigger, node, {
        strategy,
        placement: align === "center" ? "bottom" : `bottom-${align}`,
        middleware: [
          offset(gap),
          flip({ padding: EDGE, crossAxis: false, flipAlignment: false }),
          shift({ padding: EDGE }),
          size({
            padding: EDGE,
            apply({ availableWidth, availableHeight, rects }) {
              if (current !== revision) return;
              node.style.maxHeight = Math.max(0, availableHeight) + "px";
              node.style.maxWidth = Math.max(0, availableWidth) + "px";
              if (matchWidth) node.style.width = rects.reference.width + "px";
            },
          }),
        ],
      }).then(({ x, y }) => {
        if (current !== revision) return;
        node.style.left = x + "px";
        node.style.top = y + "px";
        node.style.visibility = "visible";
        positioned();
      });
    });
    return () => {
      revision++;
      stop();
      releasePanel();
      releaseTrigger();
    };
  }, [anchor, panel, open, align, matchWidth, gap, scrollRef]);
}
