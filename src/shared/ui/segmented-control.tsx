"use client";

import type { CSSProperties, ReactNode } from "react";

type SegmentedControlOption<T extends string> = {
  value: T;
  label: ReactNode;
  id?: string;
  controls?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * 平台统一的轨道分段切换器（固定等宽单行，白色浮起滑块平滑滑动，悬停仅加深字色）。
 * 支持 group（aria-pressed）与 tablist（aria-selected）两种无障碍角色，
 * 以及 standard（36px）与 compact（32px）两档密度。
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  role = "group",
  size = "default",
  surface = "surface",
  disabled = false,
  className = "",
  indicatorTestId,
  optionClassName = "",
}: {
  value: T;
  options: ReadonlyArray<SegmentedControlOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
  role?: "group" | "tablist";
  size?: "default" | "compact";
  surface?: "surface" | "canvas";
  disabled?: boolean;
  className?: string;
  indicatorTestId?: string;
  optionClassName?: string;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const trackStyle = {
    "--seg-count": options.length,
  } as CSSProperties;

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      data-size={size === "compact" ? "compact" : undefined}
      data-surface={surface === "canvas" ? "canvas" : undefined}
      className={`segmented-control ${size === "default" ? "type-control" : ""} ${className}`.trim()}
      style={trackStyle}
      onKeyDown={role === "tablist" ? (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
        const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(
          ':scope > [role="tab"]:enabled',
        ));
        const index = tabs.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        const next = {
          ArrowRight: (index + 1) % tabs.length,
          ArrowLeft: (index - 1 + tabs.length) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        tabs[next].focus();
        tabs[next].click();
      } : undefined}
    >
      <span
        aria-hidden="true"
        data-testid={indicatorTestId}
        className="segmented-thumb"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
      />
      {options.map((option) => {
        const selected = option.value === value;
        const isDisabled = disabled || option.disabled;
        const stateProps =
          role === "tablist"
            ? { role: "tab" as const, "aria-selected": selected, tabIndex: selected ? 0 : -1 }
            : { "aria-pressed": selected };
        return (
          <button
            key={option.value}
            type="button"
            id={option.id}
            aria-controls={option.controls}
            disabled={isDisabled}
            onClick={() => onChange(option.value)}
            className={`segmented-option ${optionClassName} ${option.className ?? ""}`.trim()}
            {...stateProps}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
