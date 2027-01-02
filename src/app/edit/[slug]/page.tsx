import { getSharingImpact } from "@/features/sharing/report-share";
import { getOpenReviewCountsForReports } from "@/features/reviews/review-store";
import { redirect } from "next/navigation";
import { EditReportForm } from "@/features/reports/editing/edit-report-form";
import { requireSession } from "@/features/session/session";
import { getReportBySlug } from "@/features/reports/data/reports-db";
import { requireTagColor } from "@/features/reports/tag-colors";

export default async function EditReportPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  // 鉴权：未登录 → 登录页
  const session = await requireSession();

  // 归属校验：只能编辑自己的项目
  const report = await getReportBySlug(session.user.id, slug);
  if (!report) {
    redirect("/home");
  }

  const [impact, open] = await Promise.all([
    getSharingImpact(report.id),
    getOpenReviewCountsForReports([report.id], { includeOwnerOnly: true }),
  ]);
  return (
    <EditReportForm
      impact={{ ...impact, open: open.get(report.id) ?? 0 }}
      account={session.user.id}
      slug={report.slug}
      version={report.write_version}
      initial={{
        title: report.title,
        displayMode: report.display_mode,
        date: report.date,
        tag: report.tag,
        tagColor: requireTagColor(report.tag_color),
        keywords: report.keywords,
        description: report.description,
      }}
    />
  );
}
