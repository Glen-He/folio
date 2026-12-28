"use client";
import { useEffect, useRef, useState } from "react";
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
} from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import type { ReviewParentCommand } from "@/features/reports/viewer/report-review-protocol";

export function ReadingFind({
  send,
  count,
  close,
  restore,
}: {
  send: (cmd: ReviewParentCommand) => void;
  count: string;
  close: () => void;
  restore?: () => void;
}) {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const timer = useRef<number | undefined>(undefined);
  const [composing, setComposing] = useState(false);
  const action = useRef(send);
  useEffect(() => {
    action.current = send;
  }, [send]);
  useEffect(() => {
    if (composing) return;
    if (!value) {
      action.current({ type: "find-text", text: "", interactive: true });
      return;
    }
    timer.current = window.setTimeout(
      () =>
        action.current({ type: "find-text", text: value, interactive: true }),
      160,
    );
    return () => window.clearTimeout(timer.current);
  }, [value, composing]);
  useEffect(() => () => action.current({ type: "find-text", text: "" }), []);
  function step(dir: number) {
    window.clearTimeout(timer.current);
    action.current({
      type: "find-text",
      text: value,
      step: dir,
      interactive: true,
    });
  }
  return (
    <div className="reading-pill reading-find" role="search">
      <input
        ref={input}
        {...NO_AUTOFILL_INPUT_PROPS}
        maxLength={120}
        aria-label="在汇报中查找"
        placeholder="查找"
        value={value}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <span aria-live="polite">{value && count}</span>
      <button
        disabled={
          composing || !value.trim() || count === "未找到" || count === "1 / 1"
        }
        data-hint="Shift + Enter"
        aria-label="上一处"
        onClick={() => step(-1)}
      >
        <IconChevronLeft />
      </button>
      <button
        disabled={
          composing || !value.trim() || count === "未找到" || count === "1 / 1"
        }
        data-hint="Enter"
        aria-label="下一处"
        onClick={() => step(1)}
      >
        <IconChevronRight />
      </button>
      {restore && (
        <button className="reading-restore" onClick={restore}>
          恢复筛选
        </button>
      )}
      <button aria-label="关闭查找" onClick={close}>
        <IconClose />
      </button>
    </div>
  );
}
