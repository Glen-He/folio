"use client";
import { useEffect, useRef, useState } from "react";
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
} from "@/shared/ui/icons";
import { useAnchoredPopover } from "@/shared/ui/use-anchored-popover";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import type { ReviewParentCommand } from "@/features/reports/viewer/report-review-protocol";

export function ReadingFind({
  send,
  align,
  results: response,
  close,
  restore,
}: {
  send: (cmd: ReviewParentCommand) => void;
  align: "start" | "end";
  results: { query: string; rows: string[]; total: number; current: number; page: number } | null;
  close: () => void;
  restore?: () => void;
}) {
  const [value, setValue] = useState("");
  const [expanded, expand] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const timer = useRef<number | undefined>(undefined);
  const [composing, setComposing] = useState(false);
  // 输入变化后立即停用旧结果，避免在防抖和跨窗口回执期间打开上次命中。
  const results = !composing && value && response?.query === value ? response : null;
  const count = !results ? "" : results.current ? results.current + " / " + results.total
    : results.total ? results.total + " 项" : "未找到";
  const showList = expanded && !!results?.total;
  useAnchoredPopover(bar, panel, showList, { align, gap: 8 });
  useEffect(() => {
    if (!showList) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !bar.current?.contains(event.target)) expand(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [showList]);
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
    <div
      ref={bar}
      className="reading-pill reading-find"
      role="search"
      onKeyDownCapture={(e) => {
        if (showList && !e.nativeEvent.isComposing && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          expand(false);
          input.current?.focus();
        }
      }}
    >
      <input
        ref={input}
        {...NO_AUTOFILL_INPUT_PROPS}
        maxLength={120}
        aria-label="在汇报中查找"
        placeholder="查找"
        value={value}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onChange={(e) => {
          expand(false);
          setValue(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <button
        type="button"
        className="find-count"
        aria-label="查找结果"
        aria-live="polite"
        disabled={!results?.total}
        aria-expanded={showList}
        onClick={() => expand(!expanded)}
      >
        {count}
      </button>
      {showList && results && (
        <div ref={panel} className="find-matches" style={{ visibility: "hidden" }}>
          {results.rows.map((row, i) => (
            <button
              type="button"
              key={i}
              onClick={() => {
                expand(false);
                input.current?.focus();
                send({
                  type: "find-text",
                  text: value,
                  interactive: true,
                  hit: i + results.page * 40,
                });
              }}
            >
              {row}
            </button>
          ))}
          {results.total > 40 && (
            <div className="flex gap-[var(--option-gap)]">
              <button
                type="button"
                disabled={!results.page}
                onClick={() => {
                  send({ type: "find-page", page: results.page - 1 });
                  panel.current?.scrollTo(0, 0);
                }}
              >
                上一页
              </button>
              <button
                type="button"
                disabled={results.total <= (results.page + 1) * 40}
                onClick={() => {
                  send({ type: "find-page", page: results.page + 1 });
                  panel.current?.scrollTo(0, 0);
                }}
              >
                下一页
              </button>
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        disabled={
          !results || results.total === 0 || (results.current === 1 && results.total === 1)
        }
        aria-label="上一处"
        onClick={() => step(-1)}
      >
        <IconChevronLeft />
      </button>
      <button
        type="button"
        disabled={
          !results || results.total === 0 || (results.current === 1 && results.total === 1)
        }
        aria-label="下一处"
        onClick={() => step(1)}
      >
        <IconChevronRight />
      </button>
      {restore && (
        <button type="button" className="reading-restore" onClick={restore}>
          恢复筛选
        </button>
      )}
      <button type="button" aria-label="关闭查找" onClick={close}>
        <IconClose />
      </button>
    </div>
  );
}
