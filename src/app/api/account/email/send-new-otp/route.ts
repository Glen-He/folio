import { traceRoute } from "@/infrastructure/logging/trace-route";
import { emailInput } from "@/features/account/account-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import {
  AccountVerificationError,
  accountVerificationErrorResponse,
} from "@/features/account/account-verification-errors";
import { sendNewEmailOtp } from "@/features/account/send-account-otp";

export const POST = traceRoute(
  "POST /api/account/email/send-new-otp",
  async function POST(request: Request) {
    const session = await getApiSession();
    if (!session) return Response.json({ error: "未登录" }, { status: 401 });
    const body = await readJsonObject(request, emailInput);
    if (body instanceof Response) return body;
    try {
      const result = await sendNewEmailOtp({
        userId: session.user.id,
        originalEmail: session.user.email,
        changeToken: body.emailChangeToken,
        newEmail: body.newEmail.trim().toLowerCase(),
      });
      return Response.json(result);
    } catch (error) {
      if (error instanceof AccountVerificationError) return accountVerificationErrorResponse(error);
      throw error;
    }
  },
);
