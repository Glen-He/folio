"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconAlertTriangle, IconCheck, IconCopy } from "@/shared/ui/icons";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";

export const COPY_FEEDBACK_MS = 2_000;

type CopySource = string | (() => string);

type CopyFeedbackProps = {
  text: CopySource;
  label: string;
  copiedLabel?: string;
  disabled?: boolean;
  className?: string;
  onCopyError?: () => void;
};

/** 只按浏览器的实际写入结果反馈，避免授权等待期间发起第二次复制。 */
export async function writeClipboardText(value: string): Promise<void> {
  await navigator.clipboard.writeText(value);
}

function useCopyFeedback({
  text,
  onCopyError,
}: Pick<CopyFeedbackProps, "text" | "onCopyError">) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const request = useRef(0);
  const writing = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    request.current++;
    window.clearTimeout(timer.current);
  }, []);

  const copy = useCallback(async () => {
    if (writing.current) return;
    writing.current = true;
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
    } finally {
      writing.current = false;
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
