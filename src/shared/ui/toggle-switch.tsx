"use client";

import { Switch } from "@base-ui/react/switch";

/** 仅开关及其四周 6px 热区可点，行内文字和空白不触发切换。 */
export function ToggleSwitch({
  checked,
  disabled = false,
  pending = false,
  muted = disabled,
  label,
  testId,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  pending?: boolean;
  muted?: boolean;
  label: string;
  testId?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch.Root
      nativeButton
      render={<button type="button" />}
      checked={checked}
      aria-busy={pending || undefined}
      aria-label={label}
      disabled={disabled || pending}
      onCheckedChange={onChange}
      // 6px padding + 等量负外边距：点击余量变大，滑轨的视觉位置与原来一致
      className={`group -mr-1.5 inline-flex h-[34px] pointer-coarse:min-h-[var(--field-height-row)] w-[50px] shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-1.5 disabled:cursor-not-allowed ${
        pending || muted ? "opacity-45" : ""
      }`}
    >
      <span
        aria-hidden
        data-testid={testId}
        className={`relative block h-[22px] w-[38px] shrink-0 rounded-full transition-[background-color,box-shadow] group-focus-visible:ring-2 group-focus-visible:ring-[var(--success)]/25 group-focus-visible:ring-offset-2 ${checked ? "bg-[var(--success)]" : "bg-[var(--control-off)]"}`}
      >
        <Switch.Thumb className="absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-[var(--surface)] shadow-sm transition-transform data-checked:translate-x-4" />
      </span>
    </Switch.Root>
  );
}
