"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconAlertTriangle, IconCheck, IconCopy } from "@/shared/ui/icons";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";

export const COPY_FEEDBACK_MS = 2_000;
const CLIPBOARD_TIMEOUT_MS = 800;

type CopySource = string | (() => string);

type CopyFeedbackProps = {
  text: CopySource;
  label: string;
  copiedLabel?: string;
  disabled?: boolean;
  className?: string;
  onCopyError?: () => void;
};

export async function writeClipboardText(value: string): Promise<void> {
  try {
    if (!navigator.clipboard || !window.isSecureContext) {
      throw new Error("clipboard API unavailable");
    }
    let timeoutId: number | null = null;
    try {
      await Promise.race([
        navigator.clipboard.writeText(value),
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(
            () => reject(new Error("clipboard write timed out")),
            CLIPBOARD_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
    return;
  } catch {
    const activeElement = document.activeElement;
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.readOnly = true;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    // 原生弹窗外的节点不可聚焦，回退选区必须放在当前弹窗内。
    const host = activeElement?.closest("dialog[open]") ?? document.body;
    host.appendChild(textarea);
    try {
      textarea.select();
      if (!document.execCommand("copy")) throw new Error("clipboard fallback failed");
    } finally {
      textarea.remove();
      if (activeElement instanceof HTMLElement) {
        activeElement.focus({ preventScroll: true });
      }
    }
  }
}

function useCopyFeedback({
  text,
  onCopyError,
}: Pick<CopyFeedbackProps, "text" | "onCopyError">) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const request = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    request.current++;
    window.clearTimeout(timer.current);
  }, []);

  const copy = useCallback(async () => {
    const id = ++request.current;
    window.clearTimeout(timer.current);
    try {
      await writeClipboardText(typeof text === "function" ? text() : text);
      if (id !== request.current) return;
      setState("copied");
    } catch {
      if (id !== request.current) return;
      setState("failed");
      onCopyError?.();
    }
    timer.current = window.setTimeout(() => setState("idle"), COPY_FEEDBACK_MS);
  }, [onCopyError, text]);

  return { state, copy };
}

const failureLabel = "复制失败，请重试";

/** 胶囊复制按钮：双字操作只切换图标，较长操作就地反馈，宽度不变。 */
export function CopyPillButton({
  text,
  label,
  copiedLabel = "已复制",
  disabled = false,
  className = "",
  onCopyError,
}: CopyFeedbackProps) {
  const { state, copy } = useCopyFeedback({ text, onCopyError });
  const compactIcon = label.length <= 2;
  const activeNode =
    state === "idle" ? (
      label
    ) : compactIcon ? (
      state === "copied" ? (
        <IconCheck className="size-4" />
      ) : (
        <IconAlertTriangle className="size-4" />
      )
    ) : state === "copied" ? (
      copiedLabel
    ) : (
      "复制失败"
    );
  const candidateStates = compactIcon
    ? [label, { icon: <IconCheck className="size-4" /> }]
    : [label, copiedLabel, "复制失败"];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => void copy()}
      aria-label={state === "failed" ? failureLabel : state === "copied" ? copiedLabel : label}
      data-copy-variant="pill"
      data-copy-state={state}
      className={className}
    >
      <StableButtonLabel active={activeNode} states={candidateStates} />
    </button>
  );
}

/** 行内复制图标：默认灰、悬停蓝，成功后统一变为绿色勾 2 秒。 */
export function CopyIconButton({
  text,
  label,
  copiedLabel = "已复制",
  disabled = false,
  className = "",
  onCopyError,
  inline = false,
}: CopyFeedbackProps & { inline?: boolean }) {
  const { state, copy } = useCopyFeedback({ text, onCopyError });
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => void copy()}
      aria-label={state === "failed" ? failureLabel : state === "copied" ? copiedLabel : label}
      data-copy-variant="icon"
      data-copy-state={state}
      className={`${inline ? "" : "ml-1"} inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-inline)] text-[var(--icon-muted)] transition-colors enabled:hover:bg-[var(--control-bg)] enabled:hover:text-[var(--accent)] focus-visible:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${className}`}
    >
      {state === "failed" ? (
        <IconAlertTriangle className="size-[15px]" />
      ) : state === "copied" ? (
        <IconCheck className="size-[15px]" />
      ) : (
        <IconCopy className="size-[15px]" />
      )}
    </button>
  );
}
