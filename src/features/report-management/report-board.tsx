"use client";
import { useCallback, useState, useEffect, useLayoutEffect, type ReactNode } from "react";
import { APP_FULL_NAME } from "@/shared/brand";
import { PageHeader } from "@/shared/ui/page-header";
import { useReportOrder } from "./board/use-report-order";
import { QuickLook } from "./quick-look";
import { Toolbar, ReportList } from "./report-center";
import { EmptyState } from "./board/empty-state";
import type { ReportCardView } from "@/features/reports/data/report-cards";
import {
  remainingTerms,
  reportRank,
  type ReportMatch,
} from "@/features/reports/data/report-query";

type Results = {
  query: string;
  reports: ReportCardView[];
  retry: number;
  matches: Record<string, ReportMatch[]>;
  partial: boolean;
};
export function ReportBoard({
  reports: source,
  actions,
  account,
}: {
  reports: ReportCardView[];
  actions: ReactNode;
  account: string;
}) {
  const { reports, reorder } = useReportOrder(source);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [pendingOnly, setPending] = useState(false);
  const [body, setBody] = useState<Results | null>(null);
  const [retry, setRetry] = useState(0);
  const key = "workspace:v1:home:" + account;
  const [restore, setRestore] = useState<number | null>(null);
  const total = reports.filter((r) => r.openReviewCount).length;
  const pending = pendingOnly && total > 0;
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
        if (
          !value ||
          typeof value.q !== "string" ||
          typeof value.tag !== "string" ||
          !Number.isFinite(value.at) || Date.now() - value.at > 3600000
        )
          return;
        setDraft(value.q);
        setQ(value.q);
        setPending(value.pending === true);
        setTag(value.tag);
        if (Number.isFinite(value.y)) setRestore(value.y);
      } catch {
      } finally {
        setReady(true);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [key]);
  useEffect(() => {
    const remember = () => {
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({
            at: Date.now(),
            q: draft.trim(),
            tag,
            pending,
            y: window.scrollY,
          }),
        );
      } catch {}
    };
    const leaving = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a[href]"))
        remember();
    };
    document.addEventListener("click", leaving, true);
    window.addEventListener("pagehide", remember);
    return () => {
      document.removeEventListener("click", leaving, true);
      window.removeEventListener("pagehide", remember);
    };
  }, [key, draft, pending, tag]);
  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    void fetch("/api/reports/search?" + new URLSearchParams({ q }), { signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Search unavailable");
        const data = await res.json();
        signal.throwIfAborted();
        if (!data?.matches || typeof data.matches !== "object")
          throw new Error("Invalid search result");
        setBody({ ...data, query: q, reports, retry });
      })
      .catch(() => {
        if (!controller.signal.aborted) setBody({ query: q, reports, retry, matches: {}, partial: true });
      });
    return () => controller.abort();
  }, [q, reports, retry]);
  const result = body?.query === q && body.reports === reports && body.retry === retry ? body : null;
  const filtered = !!(q || pending || tag);
  const scope = reports.filter(
    (r) =>
      (!tag || r.tag === tag) &&
      (!q || !remainingTerms(r, q).length || result?.matches[r.slug]),
  );
  if (q)
    scope.sort(
      (a, b) =>
        reportRank(a, q, result?.matches[a.slug]?.[0]) -
        reportRank(b, q, result?.matches[b.slug]?.[0]),
    );
  const pendingReports = scope.filter((r) => r.openReviewCount);
  const list = pending ? pendingReports : scope;
  useLayoutEffect(() => {
    if (restore === null) return;
    const cancel = () => setRestore(null);
    const events = ["wheel", "touchstart", "pointerdown", "keydown"];
    for (const event of events) window.addEventListener(event, cancel, { capture: true, passive: true });
    const top = restore;
    const id = !q || result ? requestAnimationFrame(() => {
      window.scrollTo({ top, behavior: "instant" });
      setRestore(null);
    }) : null;
    return () => {
      if (id !== null) cancelAnimationFrame(id);
      for (const event of events) window.removeEventListener(event, cancel, true);
    };
  }, [q, result, restore]);
  const search = useCallback((next: string) => {
    setBody((current) => current?.query === next ? current : null);
    setQ(next);
  }, []);
  const clear = () => {
    setDraft("");
    search("");
    setRestore(null);
  };
  return (
    <>
      <PageHeader
        title={APP_FULL_NAME}
        actions={actions}
        meta={
          <div className="mt-2 flex items-center gap-1 type-body tabular-nums text-[var(--text-secondary)]">
            <span aria-live="polite">
              {q && !result ? "搜索中…" : "共 " + scope.length + " 份汇报"}
            </span>
            {total > 0 && (
              <>
                {" "}
                ·{" "}
                <button
                  className="btn-action"
                  disabled={!pending && !pendingReports.length}
                  aria-pressed={pending}
                  onClick={() => setPending(!pending)}
                >
                  {pendingReports.length + " 份待处理"}
                </button>
              </>
            )}
          </div>
        }
      />
      <Toolbar
        ready={ready}
        draft={draft}
        setDraft={(s) => {
          setDraft(s);
          setRestore(null);
        }}
        clear={clear}
        onSearch={search}
        account={account}
        reports={reports}
        tag={tag}
        clearTag={() => setTag("")}
      />
      {!reports.length ? (
        <div className="mt-12">
          <EmptyState icon="doc" title="暂无汇报" />
        </div>
      ) : (
        <>
          {result?.partial && (
            <div role="status" className="mt-4 text-center type-caption">
              部分正文暂时无法检索{" "}
              <button
                className="btn-action type-control-sm"
                onClick={() => setRetry((v) => v + 1)}
              >
                重试
              </button>
            </div>
          )}
          <QuickLook
            query={q}
            matches={result?.matches}
            reports={list}
            account={account}
          />
          <ReportList
            onReorder={reorder}
            reports={filtered ? list : reports}
            filtered={filtered}
            q={q}
            bodyMatches={result?.matches}
            onTag={(value) => {
              setTag(value);
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
          />
        </>
      )}
    </>
  );
}
