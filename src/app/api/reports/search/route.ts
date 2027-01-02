import { traceRoute } from "@/infrastructure/logging/trace-route";
import { getApiSession } from "@/features/session/api-session";
import { searchReportBodies } from "@/features/reports/data/report-search";

export const GET = traceRoute("GET /api/reports/search", async function GET(request: Request) {
  const session = await getApiSession();
  if (!session) return Response.json({ error: "未登录" }, { status: 401 });
  const query = new URL(request.url).searchParams.get("q")?.trim();
  if (!query || query.length > 120)
    return Response.json({ error: "请输入 1 至 120 个字符" }, { status: 400 });
  return Response.json(await searchReportBodies(session.user.id, query, request.signal), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
