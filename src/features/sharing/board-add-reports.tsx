"use client";
import { useState } from "react";
import { Modal } from "@/shared/ui/modal/modal";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { IconCheck } from "@/shared/ui/icons";
import { ShareListViewport } from "./share-list-viewport";
import type { ManagedBoard } from "./managed-board";

export function BoardAddReports({
  board,
  reports,
  onClose,
  onAdded,
}: {
  board: ManagedBoard;
  reports: { slug: string; title: string; date: string; tag: string }[];
  onClose: () => void;
  onAdded: (items: ManagedBoard["items"]) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const available = reports.filter(
    (r) => !board.items.some((i) => i.slug === r.slug),
  );
  const list = available.filter((r) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((q) =>
        [r.date, r.tag, r.title].join(" ").toLowerCase().includes(q),
      ),
  );
  async function add() {
    if (!selected.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/share-boards/" + board.id + "/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slugs: selected }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "添加失败");
        return;
      }
      onAdded(data.items);
    } catch {
      setError("添加失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title={"添加汇报 · " + board.title}
      onClose={onClose}
      busy={busy}
    >
      <input
        className="input w-full"
        {...NO_AUTOFILL_INPUT_PROPS}
        placeholder="搜索汇报、标签或日期"
        aria-label="搜索可添加汇报"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ShareListViewport className="option-list my-3 h-[calc(8*var(--option-height)+7*var(--option-gap))]">
        {list.map((r) => (
          <button
            key={r.slug}
            type="button"
            disabled={busy}
            className="flex w-full items-center gap-2 px-2 text-left type-body hover:bg-[var(--control-hover)] aria-pressed:bg-[var(--accent-soft)] aria-pressed:text-[var(--accent-text)]"
            aria-pressed={selected.includes(r.slug)}
            onClick={() => {
              setError("");
              setSelected((xs) =>
                xs.includes(r.slug)
                  ? xs.filter((x) => x !== r.slug)
                  : [...xs, r.slug],
              );
            }}
          >
            <span className="shrink-0 type-caption tabular-nums text-[var(--text-secondary)]">
              {r.date}
            </span>
            <span className="min-w-0 flex-1">{r.title}</span>
            {selected.includes(r.slug) && <IconCheck className="size-4" />}
          </button>
        ))}
        {!list.length && (
          <p className="mt-6 text-center type-caption text-[var(--text-secondary)]">
            {available.length ? "没有匹配的汇报" : "暂无可添加的汇报"}
          </p>
        )}
      </ShareListViewport>
      <div className="flex items-center gap-2">
        <p role="alert" className="field-message flex-1">
          {error}
        </p>
        <button disabled={busy} className="btn-secondary" onClick={onClose}>
          取消
        </button>
        <button
          className="btn-primary"
          disabled={busy || !selected.length}
          onClick={add}
        >
          {selected.length ? "添加（" + selected.length + "）" : "添加"}
        </button>
      </div>
    </Modal>
  );
}
