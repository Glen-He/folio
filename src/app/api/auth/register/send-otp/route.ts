import { traceRoute } from "@/infrastructure/logging/trace-route";
import { registrationOtp } from "@/features/auth/registration-input";
import { readJsonObject } from "@/app/api/json-object";
import { clientIp } from "@/infrastructure/security/client-ip";
import { sendRegistrationOtp } from "@/features/auth/send-registration-otp";
import {
  RegistrationError,
  registrationErrorCopy,
  registrationErrorResponse,
} from "@/features/auth/registration-errors";
import { inviteCodeHasValidFormat, normalizeInviteCode } from "@/features/auth/invite-code";

export const POST = traceRoute(
  "POST /api/auth/register/send-otp",
  async function POST(request: Request) {
    const body = await readJsonObject(request, registrationOtp);
    if (body instanceof Response) return body;
    const email = body.email.trim().toLowerCase();
    const inviteCode = normalizeInviteCode(body.inviteCode ?? "");
    if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: "邮箱格式不正确" }, { status: 400 });
    }
    if (inviteCode && !inviteCodeHasValidFormat(inviteCode)) {
      return Response.json(
        { code: "INVITE_FORMAT", error: registrationErrorCopy("INVITE_FORMAT") },
        { status: 400 },
      );
    }

    try {
      await sendRegistrationOtp({
        email,
        inviteCode,
        clientIp: clientIp(request.headers),
        requestUrl: request.url,
        headers: request.headers,
      });
      return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof RegistrationError) {
        const response = registrationErrorResponse(error);
        response.headers.set("Cache-Control", "no-store");
        return response;
      }
      throw error;
    }
  },
);
