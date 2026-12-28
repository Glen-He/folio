import Link from "next/link";
import { boardReportShareUrl } from "./board-report-url";
import { ShareManagementEmptyState } from "./share-management-empty-state";
import { ReportCardLink } from "@/features/reports/report-card-link";
import { type ShareBoardItemView } from "@/features/sharing/share-board";
import { IconMessageSquare } from "@/shared/ui/icons";

function monthLabel(key: string): string {
  const [year, month] = key.split("-");
  return `${year} 年 ${Number(month)} 月`;
}

export function ShareBoardPublic({ title, token, items }: {
  title: string;
  token: string;
  items: ShareBoardItemView[];
}) {
  const months = new Map<string, ShareBoardItemView[]>();
  for (const item of items) {
    const key = item.date.slice(0, 7);
    const month = months.get(key) ?? [];
    month.push(item);
    months.set(key, month);
  }

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <div className="mb-[42px]">
          <h1 className="type-page-title tracking-[-0.02em]">{title}</h1>
          <p className="mt-2 type-body tabular-nums text-[var(--text-secondary)]">{items.length > 0 && `共 ${items.length} 份汇报`}</p>
        </div>

        {items.length === 0 ? (
          <ShareManagementEmptyState
            title="分享者暂未添加内容"
            size="page"
          />
        ) : (
          <div className="space-y-14">
            {Array.from(months).map(([month, reports]) => (
              <section key={month}>
                <h2 className="mb-5 type-card-title text-[var(--text-secondary)]">{monthLabel(month)}</h2>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {reports.map((report) => {
                    const isBare = report.displayMode === "bare";
                    const href = isBare
                      ? boardReportShareUrl(token, report.id)
                      : `/board/${token}/item/${report.id}`;
                    const reviewHref = isBare
                      ? `${href}&reviews=1`
                      : `${href}?reviews=1`;
                    return (
                      <div key={report.id} className="group/report-card relative transition-transform duration-200 hover:-translate-y-0.5">
                        {/* 匿名入口只在点击时读取，避免批量预取耗尽访客的查询额度。 */}
                        <ReportCardLink prefetch={false} report={report} href={href} />
                        {report.openReviewCount && report.openReviewCount > 0 ? (
                          <Link
                            href={reviewHref}
                            prefetch={false}
                            target={isBare ? "_blank" : undefined}
                            rel={isBare ? "noopener noreferrer" : undefined}
                            draggable={false}
                            aria-label={`${report.title} 有 ${report.openReviewCount} 条待处理批注`}
                            className="report-card-review-pill absolute bottom-5 left-5 z-[var(--z-card-action)] transition-colors hover:bg-[var(--accent-soft-hover)]"
                          >
                            <IconMessageSquare className="h-[13px] w-[13px] shrink-0" />
                            <span>{report.openReviewCount} 条待审阅</span>
                          </Link>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
