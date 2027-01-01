"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import type { CSSProperties, ReactNode } from "react";

/** 单选按钮组。再次按下当前项时默认保持选中，允许取消的场景显式声明行为。 */
export function ChoiceGroup<T extends string>({
  value,
  onChange,
  onReselect,
  ...group
}: {
  value: T | null;
  onChange: (value: T) => void;
  onReselect?: () => void;
  "aria-label"?: string;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ToggleGroup<T>
      {...group}
      value={value === null ? [] : [value]}
      onValueChange={([next], details) => {
        if (next !== undefined) onChange(next);
        else {
          details.cancel();
          onReselect?.();
        }
      }}
    />
  );
}

export function Choice(props: {
  value: string;
  disabled?: boolean;
  "aria-label"?: string;
  style?: CSSProperties;
  className?: string;
  children?: ReactNode;
}) {
  return <Toggle {...props} />;
}
