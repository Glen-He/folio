import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { submitReportRequest } from "@/features/reports/upload/report-endpoint";
import { getApiSession } from "@/features/session/api-session";
import { deleteReport } from "@/features/reports/upload/delete-report";
import { uploadFailureResponse } from "@/features/reports/upload/upload-errors";

export const PATCH = traceRoute(
  "PATCH /api/reports/[slug]",
  async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });
    const id = readOperationId(req);
    if (id instanceof Response) return id;
    return submitReportRequest(req, session.user.id, id, (await ctx.params).slug);
  },
);

// 删除语句同时校验归属和存在性，避免先查询再删除。
export const DELETE = traceRoute(
  "DELETE /api/reports/[slug]",
  async function DELETE(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
    const session = await getApiSession();
    if (!session) {
      return Response.json({ error: "未登录" }, { status: 401 });
    }

    const { slug } = await ctx.params;
    const result = await deleteReport(session.user.id, slug);
    if (!result.ok) {
      return uploadFailureResponse(result);
    }
    return Response.json({ ok: true });
  },
);
