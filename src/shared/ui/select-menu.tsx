"use client";

import { Select } from "@base-ui/react/select";
import { useState } from "react";
import { usePopupScroll } from "./popup-scroll";
import { IconCheck, IconChevronDown } from "./icons";

type SelectMenuOption<T extends string | number> = {
  value: T;
  label: string;
};

/** 保留业务值的原始类型，数字 0、空字符串均是有效选项。 */
export function SelectMenu<T extends string | number>({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  disabled = false,
  variant = "field",
  active = false,
}: ({ id: string; ariaLabel?: never } | { id?: string; ariaLabel: string }) & {
  value: T;
  options: Array<SelectMenuOption<T>>;
  onChange: (value: T) => void;
  disabled?: boolean;
  variant?: "field" | "toolbar" | "panel";
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { trigger, popup } = usePopupScroll();
  const selected = options.find((option) => option.value === value);
  const triggerClass =
    variant === "panel"
      ? `flex h-[var(--control-height-row)] w-full items-center justify-between gap-2 rounded-[var(--radius-pill)] border px-3 text-left type-control-sm outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
          open
            ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]"
            : active
              ? "border-transparent bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent-soft-hover)]"
              : "border-transparent bg-[var(--control-bg)] text-[var(--text-primary)] hover:bg-[var(--control-hover)]"
        }`
      : variant === "toolbar"
        ? `flex h-[var(--control-height)] w-full items-center justify-between gap-2 rounded-[var(--radius-pill)] border px-3.5 text-left type-control outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
            open
              ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--text-primary)]"
              : active
                ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] enabled:hover:bg-[var(--accent-soft-hover)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] enabled:hover:border-[var(--border-hover)]"
          }`
        : `flex h-[var(--field-height-row)] w-full items-center justify-between rounded-[var(--radius-control)] border bg-[var(--surface)] px-3 text-left type-input text-[var(--text-primary)] outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
            open
              ? "border-[var(--accent)]"
              : "border-[var(--border-control)] hover:border-[var(--border-hover)]"
          }`;

  return (
    <Select.Root<T>
      value={value}
      items={options}
      disabled={disabled}
      modal={false}
      onOpenChange={setOpen}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <Select.Trigger
        id={id}
        aria-label={ariaLabel}
        ref={trigger}
        className={triggerClass}
      >
        <span className="truncate">{selected?.label ?? ""}</span>
        <IconChevronDown
          className={`h-[14px] w-[14px] shrink-0 transition-transform duration-150 ${
            (variant === "toolbar" || variant === "panel") && active && !open
              ? "text-[var(--accent-text)]"
              : "text-[var(--icon-muted)]"
          } ${open ? "rotate-180" : ""}`}
        />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          positionMethod="fixed"
          alignItemWithTrigger={false}
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="popup-positioner"
        >
          <Select.Popup
            ref={popup}
            className="option-list w-[var(--anchor-width)] min-w-[min(150px,90vw)] animate-fade-in overflow-y-auto overscroll-none rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-popover)]"
          >
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                label={option.label}
                // 手动滚走后重复按边界键，活动项不变，库不会重新移动焦点。
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (
                    (event.key === "Home" && option === options[0]) ||
                    (event.key === "End" && option === options.at(-1))
                  ) {
                    event.currentTarget.scrollIntoView({
                      block: "nearest",
                      inline: "nearest",
                    });
                  }
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 text-left type-control-sm text-[var(--text-primary)] outline-none transition-colors data-highlighted:bg-[var(--control-bg)] data-selected:bg-[var(--accent-soft)] data-selected:font-semibold data-selected:text-[var(--accent-text)]"
              >
                <Select.ItemText className="min-w-0">
                  {option.label}
                </Select.ItemText>
                <IconCheck
                  className={`size-3.5 shrink-0 ${option.value === value ? "" : "invisible"}`}
                />
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
