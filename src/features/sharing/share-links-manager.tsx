"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShareSettingsModal } from "./share-settings-modal";
import { platformDate } from "@/shared/platform-time";
import { SharePurpose, useShareNotes } from "./share-purpose";
import { useShareClock } from "./use-share-clock";
import { expiryLabel, shareStatus, availability, STATUS_LABEL } from "./share-expiry";
import {
  applyShareFilter,
  ShareGroup,
  type ShareFilterState,
} from "./share-filters";
import type { DisplayMode } from "@/features/reports/display-mode";
import Link from "next/link";
import { IconExternalLink } from "@/shared/ui/icons";

import { ShareManagementEmptyState } from "@/features/sharing/share-management-empty-state";
import { ShareRowActions } from "@/features/sharing/share-row-actions";

type ManagedShareLink = {
  id: string;
  token: string;
  note: string;
  passcode: string | null;
  expiresAt: string | null;
  disabled: boolean;
  view_count: number;
  created_at: Date;
  report_title: string;
  report_slug: string;
  display_mode: DisplayMode;
};

type ManagedReportShares = Pick<
  ManagedShareLink,
  "report_title" | "report_slug" | "display_mode"
> & {
  shares: ManagedShareLink[];
};

function groupShares(rows: ManagedShareLink[]): ManagedReportShares[] {
  const groups = new Map<string, ManagedReportShares>();
  for (const share of rows) {
    let group = groups.get(share.report_slug);
    if (!group) {
      group = {
        report_title: share.report_title,
        report_slug: share.report_slug,
        display_mode: share.display_mode,
        shares: [],
      };
      groups.set(share.report_slug, group);
    }
    group.shares.push(share);
  }
  return [...groups.values()];
}

const STATUS_CLASS = {
  active: "bg-[var(--success-soft)] text-[var(--success-text)]",
  expired: "bg-[var(--control-bg)] text-[var(--text-secondary)]",
  paused: "bg-[var(--control-bg)] text-[var(--text-secondary)]",
} as const;

export function ShareLinksManager({
  rows,
  filter,
  initialNow,
}: {
  rows: ManagedShareLink[];
  filter: ShareFilterState;
  initialNow: number;
}) {
  const notes = useShareNotes();
  // 到期或筛选可能移除列表行，设置草稿需独立保留到用户退出。
  const [editing, setEditing] = useState<ManagedShareLink | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const router = useRouter();
  const refresh = () => startRefresh(() => router.refresh());
  const now = useShareClock(rows.map((row) => row.expiresAt), initialNow);
  const { list, searching } = applyShareFilter(
    rows,
    filter,
    (r) => [r.report_title, notes.valueOf(r), r.report_slug],
    (r) => availability(r, now),
    (r) => r.expiresAt,
  );
  const reports = groupShares(list);

  return (
    <section aria-label="链接列表">
      {rows.length > 0 && !reports.length ? (
        <p className="type-caption text-[var(--text-secondary)]">
          没有匹配的链接
        </p>
      ) : reports.length === 0 ? (
        <ShareManagementEmptyState
          title="还没有分享链接"
          hint="在汇报的「分享」中生成链接"
        />
      ) : (
        <div data-share-links-grid className="grid grid-cols-1 gap-5">
          {reports.map((report) => {
            const viewCount = report.shares.reduce(
              (total, share) => total + Number(share.view_count),
              0,
            );
            const href = `/view/${report.report_slug}`;
            const newTab = report.display_mode === "bare";

            return (
              <article
                key={report.report_slug}
                data-share-link-card
                data-report-slug={report.report_slug}
                className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] px-[22px] py-5 shadow-[var(--shadow-card)] md:px-[30px]"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={href}
                      target={newTab ? "_blank" : undefined}
                      rel={newTab ? "noopener noreferrer" : undefined}
                      className="block w-fit max-w-full break-words type-card-title title-action"
                    >
                      {report.report_title}
                    </Link>
                    <p className="mt-1 truncate type-caption tabular-nums text-[var(--text-secondary)]">
                      {report.shares.length} 条链接 · {viewCount} 次浏览
                    </p>
                  </div>
                  {newTab && (
                    <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 type-badge text-[var(--accent-text)]">
                      网页
                    </span>
                  )}
                  <div className="shrink-0">
                    <Link
                      href={href}
                      target={newTab ? "_blank" : undefined}
                      rel={newTab ? "noopener noreferrer" : undefined}
                      className="btn-pill"
                    >
                      {newTab ? "打开网页" : "打开汇报"}
                      {newTab && (
                        <IconExternalLink className="h-3 w-3" strokeWidth={2} />
                      )}
                    </Link>
                  </div>
                </div>

                <ShareGroup searching={searching}>
                  {report.shares.map((share) => {
                    const status = shareStatus(share, now);
                    const details = [
                      share.passcode
                        ? `提取码 ${share.passcode}`
                        : "无需提取码",
                      expiryLabel(share.expiresAt, false, now),
                      `${Number(share.view_count)} 次浏览`,
                    ].join(" · ");

                    return (
                      <div
                        key={share.id}
                        data-share-item={share.id}
                        className="grid gap-2 py-3 grid-cols-[auto_minmax(0,1fr)] items-center sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-5"
                      >
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 type-badge ${STATUS_CLASS[status]}`}
                        >
                          {STATUS_LABEL[status]}
                        </span>
                        <span className="min-w-0 max-sm:contents sm:flex sm:gap-2 sm:items-center sm:justify-between type-caption tabular-nums text-[var(--text-secondary)]">
                          <SharePurpose editor={notes.editorFor(share)} />
                          <span className="max-sm:col-span-2 type-caption tabular-nums text-[var(--text-secondary)]">
                            <time dateTime={share.created_at.toISOString()}>
                              {platformDate(share.created_at)}
                            </time>
                            {" · "}
                            {details}
                          </span>
                        </span>
                        <ShareRowActions
                          shareId={share.id}
                          token={share.token}
                          passcode={share.passcode}
                          active={status === "active"}
                          refreshing={refreshing}
                          onSettings={() => setEditing(share)}
                          onRevoked={refresh}
                        />
                      </div>
                    );
                  })}
                </ShareGroup>
              </article>
            );
          })}
        </div>
      )}
      {editing && (
        <ShareSettingsModal
          share={editing}
          now={now}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
    </section>
  );
}
