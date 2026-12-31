import { getReportCards } from "@/features/reports/data/report-cards";
import Link from "next/link";
import { PageHeader } from "@/shared/ui/page-header";
import { IconChevronLeft } from "@/shared/ui/icons";
import { ShareManagement } from "@/features/sharing/share-management";
import { listAllShares } from "@/features/sharing/report-share";
import { requireSession } from "@/features/session/session";
import { listShareBoardsWithItems } from "@/features/sharing/share-board";

export default async function SharesPage() {
  // 未登录 → 登录页；游客沙箱到期 → 销毁并回登录页
  const session = await requireSession();

  const [rows, boards, reports] = await Promise.all([
    listAllShares(session.user.id),
    listShareBoardsWithItems(session.user.id),
    getReportCards(session.user.id),
  ]);

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <PageHeader
          title="分享管理"
          actions={
            <Link href="/home" className="btn-light">
              <IconChevronLeft className="h-[15px] w-[15px]" />
              返回
            </Link>
          }
        />

        <ShareManagement
            initialNow={Date.now()}
            reports={reports.map(({ slug, title, date, tag }) => ({
              slug,
              title,
              date,
              tag,
            }))}
            initialBoards={boards.map((board) => ({
              id: board.id,
              token: board.token,
              title: board.title,
              hasPassword: board.hasPassword,
              passcode: board.passcode,
              disabled: board.disabled,
              viewCount: board.viewCount,
              itemCount: board.itemCount,
              expiresAt: board.expiresAt?.toISOString() ?? null,
              items: board.items.map((item) => ({
                ...item,
                sharedAt: item.sharedAt.toISOString(),
              })),
            }))}

            rows={rows.map((row) => ({
              id: row.id,
              token: row.token,
              note: row.note,
              passcode: row.passcode,
              expiresAt: row.expires_at?.toISOString() ?? null,
              view_count: row.view_count,
              created_at: row.created_at,
              report_title: row.report_title,
              report_slug: row.report_slug,
              display_mode: row.display_mode,
              disabled: !!row.disabled_at,
            }))}
          />
      </div>
    </main>
  );
}
