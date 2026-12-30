"use client";
import { useState, useRef, useEffect } from "react";
import { IconCheck, IconClose, IconRefresh } from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
export function SharePurpose({
  id,
  note,
  editor,
}: {
  id: string;
  note?: string;
  editor?: {
    draft?: string;
    change: (draft?: string) => void;
    saving: (busy: boolean) => void;
    saved: (note: string) => void;
  };
}) {
  const [value, set] = useState(note ?? ""),
    [localDraft, setLocalDraft] = useState<string | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const draft = editor ? (editor.draft ?? null) : localDraft;
  const editing = draft !== null;
  function edit(next: string | null) {
    if (editor) editor.change(next ?? undefined);
    else setLocalDraft(next);
  }
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  async function save() {
    if (draft === null || busy) return;
    wait(true);
    editor?.saving(true);
    try {
      const r = await fetch("/api/shares/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: draft }),
      });
      if (!r.ok) {
        fail(true);
        return;
      }
      set(draft.trim());
      editor?.saved(draft.trim());
      edit(null);
    } catch {
      fail(true);
    } finally {
      wait(false);
      editor?.saving(false);
    }
  }
  return (
    <span className="flex min-h-[var(--control-height-row)] min-w-0 max-w-full items-center gap-2 type-caption">
      {draft === null ? (
        <button
          type="button"
          className="h-[var(--control-height-row)] truncate rounded-[var(--radius-inline)] px-2 text-[var(--text-secondary)] hover:bg-[var(--control-hover)] focus-visible:bg-[var(--control-hover)]"
          aria-label="编辑链接备注"
          onClick={() => {
            fail(false);
            edit(value);
          }}
        >
          {value || "添加备注"}
        </button>
      ) : (
        <span className="flex min-w-0 items-center gap-1">
          <input
            className={`h-[var(--control-height-row)] w-full min-w-0 rounded-[var(--radius-inline)] border bg-[var(--surface)] px-2.5 type-caption text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none transition-colors ${
              error
                ? "border-[var(--danger)]"
                : "border-[var(--border-control)] focus:border-[var(--accent)]"
            }`}
            {...NO_AUTOFILL_INPUT_PROPS}
            maxLength={40}
            ref={input}
            disabled={busy}
            aria-label="链接备注"
            aria-invalid={error}
            placeholder="仅自己可见"
            value={draft}
            onChange={(e) => {
              edit(e.target.value);
              fail(false);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
              if (e.key === "Escape") {
                if (editor && draft.trim() !== value) return;
                e.stopPropagation();
                edit(null);
              }
            }}
          />
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-inline)] text-[var(--text-secondary)] transition-colors enabled:hover:bg-[var(--control-hover)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)]"
            aria-label="取消备注"
            disabled={busy}
            onClick={() => edit(null)}
          >
            <IconClose className="size-4" />
          </button>
          <button
            type="button"
            aria-label={error ? "重试保存备注" : "保存备注"}
            disabled={busy}
            onClick={() => void save()}
            className={`grid size-8 shrink-0 place-items-center rounded-[var(--radius-inline)] transition-colors enabled:hover:bg-[var(--control-hover)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)] ${
              error ? "text-[var(--danger-text)]" : "text-[var(--accent-text)]"
            }`}
          >
            {error ? (
              <IconRefresh className="size-4" />
            ) : (
              <IconCheck className="size-4" />
            )}
          </button>
          {error && (
            <span role="alert" className="shrink-0 type-caption text-[var(--danger-text)]">
              保存失败
            </span>
          )}
        </span>
      )}
    </span>
  );
}
