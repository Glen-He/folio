"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { useId, useState, type ComponentPropsWithRef } from "react";

/** 提示只补充说明，按钮本身仍需提供独立的可访问名称。 */
export function HintButton({
  hint,
  disabled,
  ...button
}: ComponentPropsWithRef<"button"> & { hint?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const description = button["aria-describedby"];
  return (
    <Tooltip.Root
      disabled={!hint || disabled}
      disableHoverablePopup
      open={open}
      onOpenChange={(next, details) => {
        // 提示只提供说明。由受控状态收起它，把 Esc 留给当前工具或菜单。
        if (details.reason === "escape-key") {
          details.allowPropagation();
          details.cancel();
        }
        setOpen(next);
      }}
    >
      <Tooltip.Trigger
        delay={0}
        {...button}
        render={(props) => (
          <button
            type="button"
            {...props}
            disabled={disabled}
            aria-describedby={
              open && hint !== button["aria-label"]
                ? [description, id].filter(Boolean).join(" ")
                : description
            }
          />
        )}
      />
      <Tooltip.Portal>
        <Tooltip.Positioner
          positionMethod="fixed"
          side="top"
          sideOffset={8}
          collisionPadding={8}
          className="popup-positioner pointer-events-none"
        >
          <Tooltip.Popup role="tooltip" id={id} className="control-hint">
            {hint}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
