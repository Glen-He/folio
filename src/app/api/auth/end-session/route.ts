import { traceRoute } from "@/infrastructure/logging/trace-route";
import { NextResponse } from "next/server";
import { endSession } from "@/features/session/end-session";
import { EndSessionError, endSessionErrorResponse } from "@/features/session/end-session-errors";

export const POST = traceRoute("POST /api/auth/end-session", async function POST(request: Request) {
  let result;
  try {
    result = await endSession({
      requestUrl: request.url,
      headers: request.headers,
    });
  } catch (error) {
    if (error instanceof EndSessionError) return endSessionErrorResponse();
    throw error;
  }

  const response = NextResponse.json({ ok: true });
  for (const cookie of result.setCookies) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
});
