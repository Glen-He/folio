import { traceRoute } from "@/infrastructure/logging/trace-route";
import { sharePatch } from "@/features/sharing/share-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import {
  revokeReportShare,
  saveShareNote,
  updateReportShareSettings,
} from "@/features/sharing/report-share";
import { ReportShareError, reportShareErrorResponse } from "@/features/sharing/report-share-errors";

export const PATCH = traceRoute(
  "PATCH /api/shares/[id]",
  async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });

    const { id } = await params;
    const body = await readJsonObject(request, sharePatch);
    if (body instanceof Response) return body;
    try {
      if ("note" in body) {
        await saveShareNote(session.user.id, id, body.note);
        return Response.json({ ok: true });
      }
      const result = await updateReportShareSettings({
        userId: session.user.id,
        shareId: id,
        expiresInDays: body.expiresInDays,
        password: body.password,
        regeneratePassword: body.regeneratePassword,
        disabled: body.disabled,
      });
      return Response.json({ ok: true, passcode: result.passcode });
    } catch (error) {
      if (error instanceof ReportShareError) {
        return reportShareErrorResponse(error);
      }
      throw error;
    }
  },
);

export const DELETE = traceRoute(
  "DELETE /api/shares/[id]",
  async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });

    const { id } = await params;
    try {
      await revokeReportShare(session.user.id, id);
      return Response.json({ ok: true });
    } catch (error) {
      if (error instanceof ReportShareError) {
        return reportShareErrorResponse(error);
      }
      throw error;
    }
  },
);
