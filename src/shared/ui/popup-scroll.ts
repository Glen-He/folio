"use client";

import { useCallback, useRef, type RefObject } from "react";
import { bindScrollBoundary } from "./scroll-boundary";

/** 浮层打开时，触发器和固定栏的滚轮也交给本层列表。 */
export function bindPopupScroll(
  trigger: HTMLElement | null,
  node: HTMLElement,
  area = node,
) {
  const release = bindScrollBoundary(node, area);
  const releaseTrigger = trigger && bindScrollBoundary(trigger, area);
  return () => {
    releaseTrigger?.();
    release();
  };
}

export function usePopupScroll(list?: RefObject<HTMLElement | null>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      return bindPopupScroll(trigger.current, node, list?.current ?? node);
    },
    [list],
  );
  return { trigger, popup };
}
