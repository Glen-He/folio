import { getApiSession } from "@/features/session/api-session";
import { addBoardReports } from "@/features/sharing/share-board";
import {
  ShareBoardError,
  shareBoardErrorResponse,
} from "@/features/sharing/share-board-errors";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getApiSession();
  if (!session) return Response.json({ error: "未登录" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (
    !Array.isArray(body?.slugs) ||
    !body.slugs.length ||
    !body.slugs.every(
      (s: unknown) => typeof s === "string" && s.length > 0 && s.length <= 128,
    )
  )
    return Response.json({ error: "请选择汇报" }, { status: 400 });
  try {
    return Response.json({
      items: await addBoardReports(session.user.id, id, body.slugs),
    });
  } catch (e) {
    if (e instanceof ShareBoardError) return shareBoardErrorResponse(e);
    throw e;
  }
}
