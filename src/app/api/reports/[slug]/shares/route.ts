import { traceRoute } from "@/infrastructure/logging/trace-route";
import { shareInput } from "@/features/sharing/share-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import { createReportShare, listSharesBySlug } from "@/features/sharing/report-share";
import { ReportShareError, reportShareErrorResponse } from "@/features/sharing/report-share-errors";

export const GET = traceRoute(
  "GET /api/reports/[slug]/shares",
  async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });

    const { slug } = await params;
    const shares = await listSharesBySlug(session.user.id, slug);
    return Response.json(
      {
        shares: shares.map((share) => ({
          id: share.id,
          note: share.note,
          token: share.token,
          hasPassword: share.password_hash !== null,
          passcode: share.passcode,
          expiresAt: share.expires_at,
          disabled: share.disabled_at !== null,
          viewCount: Number(share.view_count),
          createdAt: share.created_at,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);

export const POST = traceRoute(
  "POST /api/reports/[slug]/shares",
  async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });

    const { slug } = await params;
    const body = await readJsonObject(request, shareInput);
    if (body instanceof Response) return body;
    try {
      const share = await createReportShare({
        userId: session.user.id,
        userEmail: session.user.email,
        slug,
        requestedPasscode: body.password,
        passwordProtected: body.passwordProtected,
        expiresInDays: body.expiresInDays,
      });
      return Response.json({ ok: true, share });
    } catch (error) {
      if (error instanceof ReportShareError) {
        return reportShareErrorResponse(error);
      }
      throw error;
    }
  },
);
