"use client";

import { IconSearch } from "@/shared/ui/icons";
import { reviewLabel } from "./review-label";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { IconChevronLeft, IconClose } from "@/shared/ui/icons";
import { SearchField } from "@/shared/ui/search-field";
import { SelectMenu } from "@/shared/ui/select-menu";
import { describeItemAnchor } from "../review-export";
import type { ReviewDetailView, ReviewItemView } from "../review-types";
import { toast } from "sonner";

export function ReviewQueue({
  initialTop,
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
  initialTop?: number;
  open: (code: string, id: string, top: number) => void;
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
  const restoreTop = useRef(initialTop);
  useLayoutEffect(() => {
    if (body.current && restoreTop.current !== undefined) {
      body.current.scrollTop = restoreTop.current;
      restoreTop.current = undefined;
      body.current
        .querySelector<HTMLElement>('[aria-current="true"] button')
        ?.focus({ preventScroll: true });
      return;
    }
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
            type="button"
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
            type="button"
            aria-label="搜索待处理批注"
            className="review-icon-btn"
            data-active={searching || !!search}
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
            type="button"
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
          <SearchField
            variant="panel"
            inputRef={searchField}
            ariaLabel="搜索待处理"
            placeholder="搜索批注、回复或审阅人"
            value={search}
            onChange={setSearch}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.stopPropagation();
                toggle(false);
                setSearch("");
              }
            }}
          />
        )}
        {failed && (
          <button type="button" className="btn-action type-control-sm" onClick={retry}>
            部分记录未加载，重试
          </button>
        )}
        {(counts.size > 1 || section) && (
          <SelectMenu
            ariaLabel="按章节筛选待处理批注"
            variant="panel"
            active={Boolean(section)}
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
                  type="button"
                  className="min-w-0 truncate rounded-[var(--radius-inline)] px-2 py-1 type-label text-[var(--accent-text)] hover:bg-[var(--control-hover)] focus-visible:bg-[var(--control-hover)]"
                  onClick={() =>
                    open(record.code, item.id, body.current?.scrollTop ?? 0)
                  }
                >
                  {reviewLabel(record, reviews)} · #{item.pinNumber}
                </button>
                {!record.locked && (
                  <button
                    type="button"
                    className={`btn-pill-sm shrink-0${selected === item.id ? "" : " btn-pill-sunken"}`}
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
                type="button"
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
