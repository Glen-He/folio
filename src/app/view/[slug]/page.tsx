import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getReportBySlug,
  listProjectReports,
} from "@/features/reports/data/reports-db";
import { requireSession } from "@/features/session/session";
import {
  issueCapability,
  reportBridgeToken,
} from "@/features/reports/report-capability";
import { ReportShareButton } from "@/features/sharing/report-share-button";
import { GuestSessionWatcher } from "@/features/auth/guest/guest-toasts";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";
import { getGuestExpiry } from "@/features/guest/guest-sandbox";
import { reportDocumentUrl } from "@/features/reports/serving/report-origin";
import { resolveCustomDisplayName } from "@/features/account/profile-display";
import {
  isValidReviewCode,
  issueReviewAccessToken,
} from "@/features/reviews/review-access";
import { ReportReviewViewer } from "@/features/reviews/ui/report-review-viewer";
import { IconChevronLeft } from "@/shared/ui/icons";

// 报告查看器（登录态）：只负责系统头（标题/审阅/分享/返回）+ 签发 capability 与审阅访问凭证。
// 报告本体经 /report/<cap>/ 虚拟目录原样输出，在 sandbox iframe（opaque origin）内渲染，
// 用户 HTML 绝不进入主站 DOM；审阅抽屉与全部写入接口均位于可信父页。
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    r?: string | string[];
    ri?: string | string[];
    reviews?: string | string[];
  }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const rawCode = typeof query.r === "string" ? query.r.trim() : "";
  const initialReviewCode = isValidReviewCode(rawCode) ? rawCode : null;
  const rawItem = typeof query.ri === "string" ? query.ri.trim() : "";
  const initialItemId =
    rawItem.length > 0 && rawItem.length <= 64 ? rawItem : null;
  const initialOpenDrawer = query.reviews === "1";

  // 鉴权：未登录 → 登录页；游客沙箱到期 → 销毁并回登录页
  const session = await requireSession();

  // 归属校验：从数据库确认该报告属于当前用户
  const report = await getReportBySlug(session.user.id, slug);
  if (!report) {
    redirect("/home");
  }

  const projectReports =
    report.display_mode === "frame" && report.tag && report.tag !== "其他"
      ? (await listProjectReports(session.user.id, report.tag)).map(
          (entry) => ({
            title: entry.title,
            date: entry.date,
            href: `/view/${entry.slug}`,
            current: entry.slug === slug,
          }),
        )
      : [];

  const guestExpiry = isGuestEmail(session.user.email)
    ? await getGuestExpiry(session.user.id)
    : null;

  const capability = issueCapability(
    report.id,
    report.revision_id,
    report.capability_epoch,
    { kind: "owner" },
  );

  const reviewAccessToken = issueReviewAccessToken(
    report.id,
    report.revision_id,
    {
      kind: "owner",
      userId: session.user.id,
    },
  );

  return (
    <>
      <ReportReviewViewer
        key={report.revision_id}
        projectReports={projectReports}
        revisionId={report.revision_id}
        displayMode={report.display_mode}
        src={reportDocumentUrl(capability)}
        title={report.title}
        bridgeToken={reportBridgeToken(capability)}
        reviewAccessToken={reviewAccessToken}
        isOwner
        defaultReviewerName={resolveCustomDisplayName(session.user.name) ?? ""}
        initialReviewCode={initialReviewCode}
        initialItemId={initialItemId}
        initialOpenDrawer={initialOpenDrawer}
        headerSlot={
          report.display_mode === "frame" ? (
            <header className="rpt-sys-head">
              <h1 className="rpt-sys-title">{report.title}</h1>
              <div className="flex shrink-0 items-center gap-2.5">
                <ReportShareButton slug={slug} title={report.title} />
                <Link href="/home" className="rpt-sys-back btn-light">
                  <IconChevronLeft />
                  返回
                </Link>
              </div>
            </header>
          ) : null
        }
      />
      {guestExpiry && (
        <GuestSessionWatcher expiresAt={guestExpiry.toISOString()} />
      )}
    </>
  );
}
