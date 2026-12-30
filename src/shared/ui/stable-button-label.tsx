"use client";

import type { ReactNode } from "react";

export type StableLabelState =
  | string
  | {
      text?: string;
      icon?: ReactNode;
    };

/**
 * 稳定尺寸按钮标签：通过 CSS Grid 叠放与伪元素 `content: attr(data-sizer)` 预留所有候选态的最大宽高，
 * 不向 DOM 写入隐藏文本节点（不污染 textContent、搜索与读屏），确保按钮点击或切换文案前后尺寸 0 px 变化。
 */
export function StableButtonLabel({
  active,
  states,
  className = "",
}: {
  active: ReactNode;
  states: ReadonlyArray<StableLabelState>;
  className?: string;
}) {
  return (
    <span className={`btn-stable-label${className ? ` ${className}` : ""}`}>
      {states.map((state, index) => {
        const text = typeof state === "string" ? state : state.text ?? "";
        const icon = typeof state === "string" ? null : state.icon ?? null;
        return (
          <span
            key={index}
            className="btn-stable-sizer"
            data-sizer={text}
            aria-hidden="true"
          >
            {icon}
          </span>
        );
      })}
      <span className="btn-stable-active">{active}</span>
    </span>
  );
}
