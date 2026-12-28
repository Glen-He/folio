import { getReportCards } from "@/features/reports/data/report-cards";
import { getOpenReviewCountsByUser } from "@/features/reviews/review-store";
import { ReportBoard } from "@/features/report-management/report-board";
import { GuestSessionWatcher } from "@/features/auth/guest/guest-toasts";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";
import { getGuestExpiry } from "@/features/guest/guest-sandbox";
import { requireSession } from "@/features/session/session";

import { IconLightbulb, IconShare, IconUser } from "@/shared/ui/icons";
import Link from "next/link";

export default async function HomePage() {
  // 未登录 → 登录页；游客沙箱到期 → 销毁并回登录页（见 features/session/session.ts）
  const session = await requireSession();

  // 游客：挂会话守望器（到期前 5 分钟提醒 + 到点自动退出）
  const guestExpiry = isGuestEmail(session.user.email)
    ? await getGuestExpiry(session.user.id)
    : null;

  // 从数据库读当前用户的报告及待处理审阅数
  const [rawReports, openReviewCounts] = await Promise.all([
    getReportCards(session.user.id),
    getOpenReviewCountsByUser(session.user.id),
  ]);
  const reports = rawReports.map((item) => {
    const count = openReviewCounts.get(item.slug) ?? 0;
    return count > 0 ? { ...item, openReviewCount: count } : item;
  });

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <ReportBoard reports={reports} account={session.user.id} actions={
            <>
              <Link href="/guide" className="btn-light">
                <IconLightbulb className="h-[15px] w-[15px]" />
                制作指南
              </Link>
              <Link href="/account/shared" className="btn-light">
                <IconShare className="h-[15px] w-[15px]" />
                分享管理
              </Link>
              <Link href="/account" className="btn-light">
                <IconUser className="h-[15px] w-[15px]" />
                用户中心
              </Link>
            </>
          }
        />


      </div>
      {guestExpiry && (
        <GuestSessionWatcher expiresAt={guestExpiry.toISOString()} />
      )}
    </main>
  );
}
