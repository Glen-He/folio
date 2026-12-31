"use client";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  matchFragment,
  remainingTerms,
  type ReportMatch,
} from "@/features/reports/data/report-query";
import Link from "next/link";
import type { ReportCardView as Report } from "@/features/reports/data/report-cards";
import { Modal } from "@/shared/ui/modal/modal";
import {
  IconBookmark,
  IconChevronLeft,
  IconChevronRight,
} from "@/shared/ui/icons";
import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";

function ids(key: string) {
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(entries)
      ? entries.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}
function write(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}
}
type Props = { account: string; reports: Report[] };
export function Shortcuts({
  reports,
  account,
  dismiss,
  trigger,
}: Props & {
  trigger: RefObject<HTMLInputElement | null>;
  dismiss: () => void;
}) {
  const key = "workspace:v1:pins:" + account;
  const [pins, setPins] = useState(() => ids(key));
  const recent = ids("workspace:v1:recent:" + account)
    .filter((id) => !pins.includes(id))
    .slice(0, 5);
  const focusSearch = () => trigger.current?.focus({ preventScroll: true });
  function group(label: string, list: string[]) {
    const items = list
      .map((id) => reports.find((r) => r.slug === id))
      .filter((r) => !!r);
    return items.length ? (
      <section className="grid gap-[var(--option-gap)]">
        <h3 className="px-2.5 py-1 type-caption text-[var(--text-secondary)]">
          {label}
        </h3>
        {items.map((r) => (
          <div
            className="flex min-h-[var(--option-height-compact)] items-center rounded-[var(--radius-inline)] transition-colors hover:bg-[var(--control-bg)]"
            key={r.slug}
          >
            <Link
              className="min-w-0 flex-1 [overflow-wrap:anywhere] px-2.5 py-1 type-control-sm"
              href={"/view/" + r.slug}
            >
              {r.title}
            </Link>
            <button
              className="grid size-[var(--option-height-compact)] shrink-0 place-items-center rounded-[var(--radius-inline)] transition-colors hover:bg-[var(--control-hover)]"
              onMouseDown={(e) => e.preventDefault()}
              aria-label={
                (pins.includes(r.slug) ? "取消常用 " : "设为常用 ") + r.title
              }
              aria-pressed={pins.includes(r.slug)}
              onClick={() => {
                focusSearch();
                const next = pins.includes(r.slug)
                  ? pins.filter((x) => x !== r.slug)
                  : [r.slug, ...pins];
                setPins(next);
                write(key, next);
              }}
            >
              <IconBookmark
                className={
                  pins.includes(r.slug)
                    ? "size-4 fill-current text-[var(--accent)]"
                    : "size-4 text-[var(--icon-muted)]"
                }
              />
            </button>
          </div>
        ))}
      </section>
    ) : null;
  }
  const top = group("常用", pins),
    bottom = group("最近访问", recent);
  return top || bottom ? (
    <div
      ref={(panel) => {
        if (!panel) return;
        const releasePanel = bindScrollBoundary(panel);
        const releaseTrigger =
          trigger.current && bindScrollBoundary(trigger.current, panel);
        return () => {
          releaseTrigger?.();
          releasePanel();
        };
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          focusSearch();
          dismiss();
        }
      }}
      className="absolute inset-x-0 top-full z-[var(--z-dropdown)] mt-2 max-h-[50vh] overflow-y-auto overscroll-none rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-popover)]"
    >
      {top}
      {bottom}
    </div>
  ) : null;
}

export function QuickLook({
  account,
  reports,
  query,
  matches,
}: Props & { query: string; matches?: Record<string, ReportMatch[]> }) {
  const [slug, set] = useState("");
  const index = reports.findIndex((r) => r.slug === slug),
    current = reports[index];
  const link = useRef<HTMLAnchorElement>(null);
  const match = matches?.[slug]?.[0];
  const fragment =
    current?.displayMode === "frame" && match
      ? matchFragment(
          match,
          remainingTerms(current, query)[0] ?? query.split(/\s+/)[0]!,
        )
      : "";
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (
        !a ||
        a.origin !== location.origin ||
        !a.pathname.startsWith("/view/")
      )
        return;
      const id = a.pathname.split("/")[2],
        key = "workspace:v1:recent:" + account;
      if (id)
        write(key, [id, ...ids(key).filter((s) => s !== id)].slice(0, 12));
    };
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat
      )
        return;
      if (
        current &&
        e.target instanceof Element &&
        !e.target.closest("input,textarea,button,a,select,[contenteditable]") &&
        e.target.closest('[role="dialog"]')?.contains(box.current)
      ) {
        if (e.code === "Space") {
          e.preventDefault();
          set("");
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          link.current?.click();
          return;
        }
      }
      if (current && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        set(reports[index + (e.key === "ArrowLeft" ? -1 : 1)]?.slug ?? slug);
        return;
      }
      if (
        e.code !== "Space" ||
        document.querySelector('[role="dialog"]') ||
        document.activeElement !== document.body
      )
        return;
      const target = document.querySelector<HTMLElement>(
        "[data-report-slug]:hover",
      );
      if (target?.dataset.reportSlug) {
        e.preventDefault();
        set(target.dataset.reportSlug);
      }
    };
    document.addEventListener("click", click, true);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("keydown", key);
    };
  }, [account, current, index, reports, slug]);
  useEffect(() => {
    const host = box.current;
    if (!host) return;
    const resize = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width)
        host.style.setProperty(
          "--scale",
          String(Math.min(1, entry.contentRect.width / 1328)),
        );
    });
    resize.observe(host);
    return () => resize.disconnect();
  }, [current]);
  if (!current) return null;
  return (
    <Modal open wide title={current.title} onClose={() => set("")}>
      <div
        ref={box}
        className="h-[60vh] overflow-hidden rounded-[var(--radius-control)] bg-[var(--page-bg)]"
      >
        <iframe
          key={slug}
          title="快速预览"
          className="pointer-events-none w-[1328px] border-0"
          tabIndex={-1}
          sandbox="allow-scripts"
          style={{
            zoom: "var(--scale)",
            height: "calc(60vh / var(--scale,1))",
          }}
          src={
            "/view/" +
            slug +
            "/preview" +
            (fragment ? fragment + "&quick=1" : "")
          }
        />
      </div>
      <div className="mt-4 flex items-center gap-2">
        <button
          aria-label="上一份"
          className="btn-secondary"
          disabled={!index}
          onClick={() => set(reports[index - 1]!.slug)}
        >
          <IconChevronLeft className="size-4" />
        </button>
        <button
          aria-label="下一份"
          className="btn-secondary"
          disabled={index === reports.length - 1}
          onClick={() => set(reports[index + 1]!.slug)}
        >
          <IconChevronRight className="size-4" />
        </button>
        <Link
          ref={link}
          href={"/view/" + slug + fragment}
          className="btn-primary ml-auto"
        >
          打开汇报
        </Link>
      </div>
    </Modal>
  );
}
