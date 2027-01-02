import { traceRoute } from "@/infrastructure/logging/trace-route";
import { boardPatch } from "@/features/sharing/share-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import { deleteShareBoard } from "@/features/sharing/share-board";
import { shareBoardErrorResponse, ShareBoardError } from "@/features/sharing/share-board-errors";
import { updateShareBoardSettings } from "@/features/sharing/update-share-board-settings";

export const PATCH = traceRoute(
  "PATCH /api/share-boards/[id]",
  async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });
    const { id } = await params;
    const body = await readJsonObject(req, boardPatch);
    if (body instanceof Response) return body;
    try {
      const result = await updateShareBoardSettings({
        userId: session.user.id,
        boardId: id,
        settings: body,
      });
      return Response.json({ ok: true, ...result });
    } catch (error) {
      if (error instanceof ShareBoardError) {
        return shareBoardErrorResponse(error);
      }
      throw error;
    }
  },
);

export const DELETE = traceRoute(
  "DELETE /api/share-boards/[id]",
  async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });
    const { id } = await params;
    try {
      await deleteShareBoard(session.user.id, id);
      return Response.json({ ok: true });
    } catch (error) {
      if (error instanceof ShareBoardError) {
        return shareBoardErrorResponse(error);
      }
      throw error;
    }
  },
);
