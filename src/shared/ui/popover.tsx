"use client";

import { Popover } from "@base-ui/react/popover";
import {
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { bindPopupScroll, usePopupScroll } from "./popup-scroll";

/** 带交互内容的非模态浮层，页面其余区域仍可独立滚动。 */
export function ControlPopover({
  trigger,
  initialFocus,
  open,
  onOpenChange,
  label,
  className,
  align = "start",
  children,
}: {
  trigger: ReactElement;
  initialFocus?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  className: string;
  align?: "start" | "end";
  children: ReactNode;
}) {
  const scroll = usePopupScroll();
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger ref={scroll.trigger} render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          positionMethod="fixed"
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className="popup-positioner"
        >
          <Popover.Popup
            initialFocus={initialFocus}
            ref={scroll.popup}
            aria-label={label}
            className={className}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** 搜索浮层由当前结果驱动，输入框保留焦点，列表仍处于搜索框的焦点和滚动范围内。 */
export function SearchPopup({
  anchor,
  label,
  align = "start",
  className,
  dismiss,
  panelRef,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  label: string;
  align?: "start" | "end";
  className: string;
  dismiss: () => void;
  panelRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);
  return (
    <Popover.Root
      open
      onOpenChange={(next, details) => {
        if (next) return;
        const target = details.event.target;
        if (
          target instanceof Node &&
          anchor.current?.contains(target) &&
          details.reason !== "escape-key"
        ) {
          details.cancel();
          return;
        }
        if (details.reason === "escape-key")
          anchor.current?.focus({ preventScroll: true });
        dismiss();
      }}
    >
      <div ref={container} className="contents" />
      <Popover.Portal container={container}>
        <Popover.Positioner
          anchor={anchor}
          sideOffset={8}
          align={align}
          collisionPadding={8}
          className="popup-positioner"
        >
          <Popover.Popup
            role="region"
            aria-label={label}
            className={className}
            initialFocus={false}
            finalFocus={false}
            ref={(node) => {
              if (!node) return;
              if (panelRef) panelRef.current = node;
              const release = bindPopupScroll(anchor.current, node);
              return () => {
                if (panelRef) panelRef.current = null;
                release();
              };
            }}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
