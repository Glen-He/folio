import { traceRoute } from "@/infrastructure/logging/trace-route";
import { completeInput } from "@/features/account/account-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import { finishEmailChange } from "@/features/account/finish-email-change";
import {
  AccountVerificationError,
  accountVerificationErrorResponse,
} from "@/features/account/account-verification-errors";
import { isOtpCode } from "@/shared/otp-code";
import { NEW_EMAIL_OTP_CODE_FORMAT_ERROR } from "@/features/auth/auth-errors";

export const POST = traceRoute("POST /api/account/email/complete", async function POST(req: Request) {
  const session = await getApiSession();
  if (!session) return Response.json({ error: "未登录" }, { status: 401 });
  const body = await readJsonObject(req, completeInput);
  if (body instanceof Response) return body;
  const token = body.emailChangeToken;
  const newEmail = body.newEmail.trim().toLowerCase();
  const otp = body.otp;
  if (!token) {
    return accountVerificationErrorResponse(new AccountVerificationError("EMAIL_CHANGE_PROOF_REQUIRED"));
  }
  if (!isOtpCode(otp)) {
    return Response.json({ error: NEW_EMAIL_OTP_CODE_FORMAT_ERROR }, { status: 400 });
  }
  try {
    await finishEmailChange({
      userId: session.user.id,
      currentEmail: session.user.email,
      currentSessionId: session.session.id,
      token,
      newEmail,
      otp,
    });
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AccountVerificationError) {
      return accountVerificationErrorResponse(error);
    }
    throw error;
  }
});
