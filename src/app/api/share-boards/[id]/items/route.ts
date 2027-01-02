import { traceRoute } from "@/infrastructure/logging/trace-route";
import { membershipInput } from "@/features/sharing/share-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import { addBoardReports } from "@/features/sharing/share-board";
import { ShareBoardError, shareBoardErrorResponse } from "@/features/sharing/share-board-errors";

export const POST = traceRoute(
  "POST /api/share-boards/[id]/items",
  async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });
    const { id } = await params;
    const body = await readJsonObject(req, membershipInput);
    if (body instanceof Response) return body;
    try {
      return Response.json({
        items: await addBoardReports(session.user.id, id, body.slugs),
      });
    } catch (e) {
      if (e instanceof ShareBoardError) return shareBoardErrorResponse(e);
      throw e;
    }
  },
);
