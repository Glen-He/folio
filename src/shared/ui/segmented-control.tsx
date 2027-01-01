"use client";

import { Tabs } from "@base-ui/react/tabs";
import { Choice, ChoiceGroup } from "./choice-group";
import type { CSSProperties, ReactNode } from "react";

type SegmentedControlOption<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  className?: string;
};

/** 等宽轨道只按选中序号移动，切换时复用滑块以保留动画进度。 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  tabs,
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
  tabs?: {
    panels: Record<T, ReactNode>;
    renderBar?: (list: ReactNode) => ReactNode;
    keepMounted?: boolean;
  };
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

  const track = {
    className:
      `segmented-control ${size === "default" ? "type-control" : ""} ${className}`.trim(),
    "data-size": size,
    "data-surface": surface,
    "aria-label": ariaLabel,
    style: trackStyle,
  };
  const thumb = (
    <span
      aria-hidden="true"
      data-testid={indicatorTestId}
      className="segmented-thumb"
      style={{ transform: `translateX(${activeIndex * 100}%)` }}
    />
  );
  const propsFor = (option: SegmentedControlOption<T>) => ({
    value: option.value,
    disabled: disabled || option.disabled,
    className:
      `segmented-option ${optionClassName} ${option.className ?? ""}`.trim(),
    children: option.label,
  });

  if (tabs) {
    const list = (
      <Tabs.List {...track} activateOnFocus>
        {thumb}
        {options.map((option) => (
          <Tabs.Tab key={option.value} {...propsFor(option)} />
        ))}
      </Tabs.List>
    );
    return (
      <Tabs.Root
        className="contents"
        value={value}
        onValueChange={(next) => {
          const option = options.find((o) => o.value === next);
          if (option) onChange(option.value);
        }}
      >
        {tabs.renderBar ? tabs.renderBar(list) : list}
        {options.map((option) => (
          <Tabs.Panel
            key={option.value}
            value={option.value}
            keepMounted={tabs.keepMounted}
            tabIndex={-1}
            className="inert:hidden"
          >
            {tabs.panels[option.value]}
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    );
  }

  return (
    <ChoiceGroup<T> {...track} value={value} onChange={onChange}>
      {thumb}
      {options.map((option) => (
        <Choice key={option.value} {...propsFor(option)} />
      ))}
    </ChoiceGroup>
  );
}
