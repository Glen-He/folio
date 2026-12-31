"use client";

import type { KeyboardEvent, Ref } from "react";
import { IconClose, IconSearch } from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";

/**
 * 全站统一搜索输入组件：
 * - toolbar：36px 白色浅描边胶囊（页级工具栏、弹窗列表检索）
 * - panel：32px 柔和浅灰底无粗边胶囊，聚焦切换白底细蓝边（审阅侧栏等高密度面板）
 */
export function SearchField({
  value,
  onChange,
  ariaLabel,
  placeholder,
  variant = "toolbar",
  className = "",
  inputRef,
  onKeyDown,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder: string;
  variant?: "toolbar" | "panel";
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  maxLength?: number;
}) {
  const isPanel = variant === "panel";
  return (
    <div
      className={`${isPanel ? "panel-search" : "toolbar-search"} ${className}`.trim()}
    >
      <IconSearch
        className={`${isPanel ? "size-3.5" : "size-4"} shrink-0 text-[var(--icon-muted)]`}
      />
      <input
        ref={inputRef}
        {...NO_AUTOFILL_INPUT_PROPS}
        type="search"
        aria-label={ariaLabel}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {value && (
        <button
          type="button"
          className="toolbar-search-clear"
          aria-label="清空搜索"
          onClick={(event) => {
            event.currentTarget.parentElement?.querySelector("input")?.focus({ preventScroll: true });
            onChange("");
          }}
        >
          <IconClose className="size-3.5" />
        </button>
      )}
    </div>
  );
}
