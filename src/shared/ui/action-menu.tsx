"use client";

import { Menu } from "@base-ui/react/menu";
import {
  useCallback,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { usePopupScroll } from "./popup-scroll";

/** 命令使用原生按钮，外部链接保留浏览器打开方式。 */
export function ActionItem(props: Menu.Item.Props) {
  return (
    <Menu.Item nativeButton render={<button type="button" />} {...props} />
  );
}

export function ActionChoices<T extends string>({
  value,
  children,
}: {
  value: T | null;
  children: ReactNode;
}) {
  return (
    <Menu.RadioGroup value={value} className="contents">
      {children}
    </Menu.RadioGroup>
  );
}

export function ActionChoice(props: Menu.RadioItem.Props) {
  return (
    <Menu.RadioItem
      closeOnClick
      nativeButton
      render={<button type="button" />}
      {...props}
    />
  );
}

export function ActionLink(props: Menu.LinkItem.Props) {
  return <Menu.LinkItem closeOnClick {...props} />;
}

/** 标准操作菜单挂在页面顶层。工具栏菜单留在原有全屏和悬停区域内。 */
export function ActionMenu({
  trigger,
  open,
  onOpenChange,
  disabled,
  label,
  scrollRef,
  align = "end",
  offset = 6,
  compact,
  className = "action-menu option-list",
  inline = false,
  horizontal = false,
  children,
}: {
  trigger: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  label?: string;
  scrollRef?: RefObject<HTMLElement | null>;
  align?: "start" | "center" | "end";
  offset?: number | ((trigger: HTMLElement) => number);
  compact?: boolean;
  className?: string;
  inline?: boolean;
  horizontal?: boolean;
  children: ReactNode;
}) {
  const { trigger: triggerRef, popup } = usePopupScroll(scrollRef);
  const container = useRef<HTMLDivElement>(null);
  const actions = useRef<Menu.Root.Actions>(null);
  const attachMenu = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const release = popup(node);
      const anchor = triggerRef.current;
      const top = anchor?.getBoundingClientRect().top;
      // 滚动容器移走触发器后收起菜单，避免误操作另一行。
      function onScroll(event: Event) {
        if (
          anchor &&
          event.target instanceof Node &&
          event.target.contains(anchor) &&
          anchor.getBoundingClientRect().top !== top
        )
          actions.current?.close();
      }
      if (!inline) document.addEventListener("scroll", onScroll, true);
      return () => {
        release?.();
        document.removeEventListener("scroll", onScroll, true);
      };
    },
    [inline, popup, triggerRef],
  );
  const positioner = (
    <Menu.Positioner
      positionMethod={inline ? "absolute" : "fixed"}
      side={inline ? "top" : "bottom"}
      sideOffset={
        typeof offset === "number"
          ? offset
          : () => (triggerRef.current ? offset(triggerRef.current) : 0)
      }
      align={align}
      collisionPadding={8}
      collisionAvoidance={inline ? { side: "none", align: "shift" } : undefined}
      className="popup-positioner"
    >
      <Menu.Popup
        ref={attachMenu}
        aria-label={label}
        data-density={compact ? "compact" : undefined}
        className={className}
        onFocus={(event) => {
          const node = event.currentTarget;
          if (event.target !== node) return;
          const item =
            node.querySelector<HTMLElement>(
              '[aria-current="true"], [aria-checked="true"]',
            ) ??
            node.querySelector<HTMLElement>(
              '[role^="menuitem"]:not(:disabled, [aria-disabled="true"])',
            );
          item?.focus({ preventScroll: true });
          item?.scrollIntoView({ block: "nearest", inline: "nearest" });
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </Menu.Popup>
    </Menu.Positioner>
  );
  return (
    <Menu.Root
      actionsRef={actions}
      modal={false}
      disabled={disabled}
      orientation={horizontal ? "horizontal" : "vertical"}
      open={open}
      onOpenChange={onOpenChange}
    >
      <Menu.Trigger ref={triggerRef} render={trigger} />
      {inline && <div className="contents" ref={container} />}
      <Menu.Portal container={inline ? container : undefined}>
        {positioner}
      </Menu.Portal>
    </Menu.Root>
  );
}
