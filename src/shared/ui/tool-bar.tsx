"use client";

import { Toolbar } from "@base-ui/react/toolbar";
import type { ComponentPropsWithRef } from "react";
import { HintButton } from "./hint-button";

export function ToolBar(props: ComponentPropsWithRef<"div"> & { "aria-label": string }) {
  return <Toolbar.Root {...props} />;
}

/** 工具栏共享一个 Tab 停靠点，方向键跳过不可用的工具。 */
export function ToolButton({
  disabled,
  hint,
  ...button
}: ComponentPropsWithRef<typeof HintButton>) {
  return (
    <Toolbar.Button
      disabled={disabled}
      focusableWhenDisabled={false}
      render={<HintButton hint={hint} />}
      {...button}
    />
  );
}
