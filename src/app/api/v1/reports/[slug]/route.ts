import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { submitReportRequest } from "@/features/reports/upload/report-endpoint";
import { authenticatePublisher } from "@/features/account/api-publisher";
import { getReportBySlug } from "@/features/reports/data/reports-db";

export const GET = traceRoute(
  "GET /api/v1/reports/[slug]",
  async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
    const user = await authenticatePublisher(req);
    if (user instanceof Response) return user;
    const row = await getReportBySlug(user.id, (await ctx.params).slug);
    if (!row) return Response.json({ error: "汇报不存在" }, { status: 404 });
    return Response.json(
      {
        slug: row.slug,
        writeVersion: row.write_version,
        title: row.title,
        snapshotId: row.snapshot_id,
        versionNumber: row.version_number,
      },
      { headers: { "Cache-Control": "private, no-store", ETag: `"${row.write_version}"` } },
    );
  },
);

export const PATCH = traceRoute(
  "PATCH /api/v1/reports/[slug]",
  async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
    const user = await authenticatePublisher(req);
    if (user instanceof Response) return user;
    const id = readOperationId(req);
    if (id instanceof Response) return id;
    return submitReportRequest(req, user.id, id, (await ctx.params).slug);
  },
);
