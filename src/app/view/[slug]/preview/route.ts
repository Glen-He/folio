import { traceRoute } from "@/infrastructure/logging/trace-route";
import { getReportBySlug } from "@/features/reports/data/reports-db";
import { issueCapability } from "@/features/reports/report-capability";
import { reportDocumentUrl } from "@/features/reports/serving/report-origin";
import { getApiSession } from "@/features/session/api-session";
export const GET = traceRoute(
  "GET /view/[slug]/preview",
  async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
    const session = await getApiSession();
    if (!session) return new Response(null, { status: 401 });
    const report = await getReportBySlug(session.user.id, (await params).slug);
    if (!report) return new Response(null, { status: 404 });
    const url = reportDocumentUrl(
      issueCapability(report.id, report.revision_id, report.capability_epoch, {
        kind: "owner",
      }),
    );
    return new Response(null, {
      status: 307,
      headers: { Location: url, "Cache-Control": "private, no-store" },
    });
  },
);
