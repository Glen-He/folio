"use client";
import { useCallback, useState, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useClientSnapshot } from "@/shared/use-client-snapshot";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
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

function readFilters(key: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      typeof value?.q !== "string" || typeof value.tag !== "string" ||
      !Number.isFinite(value.at) || Date.now() - value.at > 3600000
    ) return null;
    return {
      q: String(value.q),
      tag: String(value.tag),
      pending: value.pending === true,
      y: Number.isFinite(value.y) ? Number(value.y) : null,
    };
  } catch {
    return null;
  }
}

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
  const key = "workspace:v1:home:" + account;
  const saved = useClientSnapshot(() => readFilters(key));
  const ready = saved !== undefined;
  const [input, setDraft] = useState<string>();
  const [requested, setQ] = useState<string>();
  const [selected, setTag] = useState<string>();
  const [pendingOnly, setPending] = useState<boolean>();
  const draft = input ?? saved?.q ?? "";
  const q = requested ?? saved?.q ?? "";
  const tag = selected ?? saved?.tag ?? "";
  const [body, setBody] = useState<Results | null>(null);
  const [retry, setRetry] = useState(0);
  const restored = useRef(false);
  const total = reports.filter((r) => r.openReviewCount).length;
  const pending = (pendingOnly ?? saved?.pending ?? false) && total > 0;
  useEffect(() => {
    if (!ready) return;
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
  }, [ready, key, draft, pending, tag]);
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
  // 输入、请求与已展示结果分离。正文与元数据一次提交，保留上一次完整结果直到新请求结束。
  const result = q && body?.reports === reports ? body : null;
  const searching = !!q && (result?.query !== q || result.retry !== retry);
  const applied = result?.query ?? "";
  const filtered = !!(applied || pending || tag);
  const scope = reports.filter(
    (r) =>
      (!tag || r.tag === tag) &&
      (!applied || !remainingTerms(r, applied).length || result?.matches[r.slug]),
  );
  if (applied)
    scope.sort(
      (a, b) =>
        reportRank(a, applied, result?.matches[a.slug]?.[0]) -
        reportRank(b, applied, result?.matches[b.slug]?.[0]),
    );
  const pendingReports = scope.filter((r) => r.openReviewCount);
  const list = pending ? pendingReports : scope;
  useLayoutEffect(() => {
    if (saved?.y == null || restored.current) return;
    const cancel = () => { restored.current = true; };
    if (!searching) {
      window.scrollTo({ top: saved.y, behavior: "instant" });
      cancel();
      return;
    }
    const events = ["wheel", "touchstart", "pointerdown", "keydown"];
    for (const event of events) window.addEventListener(event, cancel, { capture: true, passive: true });
    return () => {
      for (const event of events) window.removeEventListener(event, cancel, true);
    };
  }, [saved, searching]);
  const search = useCallback((next: string) => {
    if (!next) setBody(null);
    setQ(next);
  }, []);
  const clear = () => {
    setDraft("");
    search("");
    restored.current = true;
  };
  const count = "共 " + scope.length + " 份汇报";
  return (
    <>
      <PageHeader
        title={APP_FULL_NAME}
        actions={actions}
        meta={
          <div className="mt-2 flex items-center gap-1 type-body tabular-nums text-[var(--text-secondary)]">
            <span aria-live="polite">
              <StableButtonLabel
                active={searching ? "搜索中…" : count}
                states={["搜索中…", count]}
              />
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
          restored.current = true;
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
            query={applied}
            matches={result?.matches}
            reports={list}
            account={account}
          />
          <ReportList
            onReorder={reorder}
            reports={filtered ? list : reports}
            filtered={filtered}
            searching={searching}
            q={applied}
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
