import { traceRoute } from "@/infrastructure/logging/trace-route";
import { getApiSession } from "@/features/session/api-session";
import { listShareBoardsForReport } from "@/features/sharing/share-board";

export const GET = traceRoute(
  "GET /api/reports/[slug]/boards",
  async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });
    const { slug } = await params;
    const boards = await listShareBoardsForReport(session.user.id, slug);
    if (!boards) return Response.json({ error: "汇报不存在" }, { status: 404 });
    return Response.json({ boards });
  },
);
