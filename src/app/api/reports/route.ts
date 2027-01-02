import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { submitReportRequest } from "@/features/reports/upload/report-endpoint";
import { getApiSession } from "@/features/session/api-session";

export const POST = traceRoute("POST /api/reports", async function POST(req: Request) {
  const session = await getApiSession();
  if (!session) return Response.json({ error: "未登录" }, { status: 401 });
  const id = readOperationId(req);
  if (id instanceof Response) return id;
  return submitReportRequest(req, session.user.id, id);
});
