"use client";

import { IconSearch } from "@/shared/ui/icons";
import { reviewLabel } from "./review-label";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconChevronLeft, IconClose } from "@/shared/ui/icons";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { SelectMenu } from "@/shared/ui/select-menu";
import { describeItemAnchor } from "../review-export";
import type { ReviewDetailView, ReviewItemView } from "../review-types";
import { toast } from "sonner";

export function ReviewQueue({
  reviews,
  items,
  section,
  search,
  setSearch,
  chapterMenu,
  selectSection,
  selected,
  select,
  open,
  resolve,
  back,
  close,
  retry,
  failed,
}: {
  reviews: ReviewDetailView[];
  items: ReviewItemView[];
  section: string;
  search: string;
  setSearch: (s: string) => void;
  chapterMenu: ReactNode;
  selectSection: (name: string) => void;
  selected: string | null;
  select: (item: ReviewItemView) => void;
  open: (code: string, id: string) => void;
  resolve: (code: string, id: string) => Promise<string | null>;
  back: () => void;
  close: () => void;
  retry: () => void;
  failed: boolean;
}) {
  const searchField = useRef<HTMLInputElement>(null);
  const [searching, toggle] = useState(false);
  useEffect(() => {
    if (searching) searchField.current?.focus();
  }, [searching]);
  const [busy, setBusy] = useState("");
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = body.current?.querySelector<HTMLElement>(
      '[aria-current="true"]',
    );
    if (el && body.current) {
      const a = el.getBoundingClientRect(),
        b = body.current.getBoundingClientRect();
      if (a.top < b.top || a.bottom > b.bottom)
        el.scrollIntoView({ block: "nearest" });
    }
  }, [selected]);
  const sources = new Map(reviews.map((r) => [r.id, r]));
  const counts = new Map<string, number>();
  for (const r of reviews)
    for (const item of r.items) {
      if (item.resolution !== "open") continue;
      const key = describeItemAnchor(item).section;
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  return (
    <>
      <header className="review-drawer-head">
        <div className="review-drawer-title-group">
          <button
            className="btn-panel-nav"
            aria-label="返回审阅列表"
            onClick={back}
          >
            <IconChevronLeft className="size-4" />
          </button>
          <h2 className="review-drawer-title">全部待处理 · {items.length}</h2>
        </div>
        <div className="review-head-actions">
          <button
            aria-label="搜索待处理批注"
            className="review-tool-icon-btn"
            aria-pressed={searching || !!search}
            onClick={() => {
              toggle(!searching);
              setSearch("");
            }}
          >
            <IconSearch className="size-4" />
          </button>
          {chapterMenu}
          <button
            className="btn-panel-nav"
            aria-label="关闭审阅面板"
            onClick={close}
          >
            <IconClose className="size-4" />
          </button>
        </div>
      </header>
      <div className="review-drawer-body" ref={body}>
        {(searching || search) && (
          <input
            ref={searchField}
            {...NO_AUTOFILL_INPUT_PROPS}
            className="input w-full mb-3"
            aria-label="搜索待处理"
            placeholder="搜索批注、回复或审阅人"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                toggle(false);
                setSearch("");
              }
            }}
          />
        )}
        {failed && (
          <button
            className="type-caption text-[var(--accent-text)]"
            onClick={retry}
          >
            部分记录未加载，重试
          </button>
        )}
        {(counts.size > 1 || section) && (
          <SelectMenu
            value={section}
            options={[
              { value: "", label: "所有章节" },
              ...Array.from(counts, ([value, n]) => ({
                value,
                label: value + " · " + n,
              })),
            ]}
            onChange={selectSection}
          />
        )}
        {!items.length && !failed && (
          <p className="review-empty-card type-caption">
            {search ? "未找到" : "暂无待处理批注"}
          </p>
        )}
        {items.map((item) => {
          const record = sources.get(item.reviewId)!;
          const meta = describeItemAnchor(item);
          return (
            <article
              key={item.id}
              className="review-item-card"
              data-active={selected === item.id}
              aria-current={selected === item.id}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  className="type-label truncate text-[var(--accent-text)]"
                  onClick={() => open(record.code, item.id)}
                >
                  {reviewLabel(record, reviews)} · #{item.pinNumber}
                </button>
                {!record.locked && (
                  <button
                    className="btn-pill-sm shrink-0"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(item.id);
                      try {
                        const error = await resolve(record.code, item.id);
                        if (error) toast.error(error);
                      } finally {
                        setBusy("");
                      }
                    }}
                  >
                    标记解决
                  </button>
                )}
              </div>
              <button
                className="block w-full text-left"
                onClick={() => select(item)}
              >
                <span className="block type-caption text-[var(--text-secondary)]">
                  {[
                    meta.section,
                    item.createdByName !== record.title
                      ? item.createdByName
                      : "",
                    record.locked ? "已归档" : "",
                    item.versionNumber < record.reportVersionNumber
                      ? "待复核"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="mt-2 block break-words whitespace-pre-wrap type-body">
                  {item.body || meta.quote || meta.location || "查看标注"}
                </span>
              </button>
            </article>
          );
        })}
      </div>
    </>
  );
}
