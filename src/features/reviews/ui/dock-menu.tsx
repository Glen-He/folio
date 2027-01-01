"use client";

import { ActionMenu } from "@/shared/ui/action-menu";
import type { ReactElement, ReactNode } from "react";

// 工具栏可能折行，浮层要让开整条工具栏。
function toolbarOffset(trigger: HTMLElement) {
  const toolbar = trigger.closest(".presenter-dock, .review-toolbar");
  return (
    8 +
    (toolbar
      ? trigger.getBoundingClientRect().top -
        toolbar.getBoundingClientRect().top
      : 0)
  );
}

export function DockMenu({
  label,
  open,
  onOpenChange,
  trigger,
  palette = false,
  align = "center",
  children,
}: {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  palette?: boolean;
  align?: "center" | "end";
  children: ReactNode;
}) {
  return (
    <ActionMenu
      inline
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      compact
      horizontal={palette}
      label={label}
      align={align}
      offset={toolbarOffset}
      className={
        palette
          ? "dock-color-popover animate-fade-in"
          : "dock-menu option-list animate-fade-in"
      }
    >
      {children}
    </ActionMenu>
  );
}
