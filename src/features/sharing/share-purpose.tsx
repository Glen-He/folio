"use client";
import { submitJson } from "@/shared/json-mutation";
import { useState, useRef, useLayoutEffect } from "react";
import { IconCheck, IconClose, IconRefresh } from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";

type Entry = {
  draft?: string;
  saving?: boolean;
  error?: boolean;
  saved?: { previous: string; value: string };
};

/** 备注归属链接列表。筛选、收折和页签切换均可能卸载某一行。 */
export function useShareNotes() {
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  function update(id: string, change: Partial<Entry>) {
    setEntries((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }

  function valueOf({ id, note = "" }: { id: string; note?: string }) {
    const saved = entries[id]?.saved;
    return saved?.previous === note ? saved.value : note;
  }

  function editorFor(row: { id: string; note?: string }) {
    const { id } = row;
    const entry = entries[id];
    const value = valueOf(row);
    const draft = entry?.draft;
    async function save() {
      if (draft === undefined || entry.saving) return;
      const note = draft.trim();
      update(id, { saving: true, error: false });
      try {
        const result = await submitJson("/api/shares/" + id, "PATCH", { note });
        if (!result.ok) {
          update(id, { saving: false, error: true });
          return;
        }
        update(id, { saving: false, draft: undefined, saved: { previous: row.note ?? "", value: note } });
      } catch {
        update(id, { saving: false, error: true });
      }
    }
    return {
      value, draft, save,
      busy: !!entry?.saving,
      error: !!entry?.error,
      edit: (next?: string) => update(id, { draft: next, error: false }),
    };
  }
  return {
    editorFor,
    valueOf,
    busy: Object.values(entries).some((entry) => entry.saving),
    dirty: (row: { id: string; note?: string }) => {
      const draft = entries[row.id]?.draft;
      return draft !== undefined && draft.trim() !== valueOf(row);
    },
  };
}

export function SharePurpose({ editor, inDialog = false }: {
  editor: ReturnType<ReturnType<typeof useShareNotes>["editorFor"]>;
  inDialog?: boolean;
}) {
  const { draft, value, busy, error, edit, save } = editor;
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusOnOpen = useRef(false);
  const editing = draft !== undefined;
  const wasEditing = useRef(editing);
  useLayoutEffect(() => {
    if (focusOnOpen.current) input.current?.select();
    focusOnOpen.current = false;
    // 保存回执到来前可能已切换到搜索或其他行，只接回因控件卸载而丢失的焦点。
    if (wasEditing.current && !editing && document.activeElement === document.body) {
      trigger.current?.focus({ preventScroll: true });
    }
    wasEditing.current = editing;
  }, [editing]);
  return (
    <span className="flex min-h-[var(--control-height-row)] min-w-0 max-w-full items-center gap-2 type-caption">
      {!editing ? (
        <button
          ref={trigger}
          type="button"
          className="h-[var(--control-height-row)] truncate rounded-[var(--radius-inline)] px-2 text-[var(--text-secondary)] hover:bg-[var(--control-hover)] focus-visible:bg-[var(--control-hover)]"
          aria-label="编辑链接备注"
          onClick={() => {
            focusOnOpen.current = true;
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
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
              if (e.key === "Escape") {
                if (inDialog && draft.trim() !== value) return;
                e.stopPropagation();
                edit();
              }
            }}
          />
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-inline)] text-[var(--text-secondary)] transition-colors enabled:hover:bg-[var(--control-hover)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)]"
            aria-label="取消备注"
            disabled={busy}
            onClick={() => edit()}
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
