import { traceRoute } from "@/infrastructure/logging/trace-route";
import { otpInput } from "@/features/account/account-input";
import { readJsonObject } from "@/app/api/json-object";
import { accountVerificationErrorResponse } from "@/features/account/account-verification-errors";
import { getApiSession } from "@/features/session/api-session";
import { createChangeToken, getUserVersion } from "@/features/account/change-tokens";
import { logSecurity } from "@/features/security-audit/security-log";
import { verifyStoredOtp } from "@/features/account/otp";
import { isOtpCode } from "@/shared/otp-code";
import { OTP_CODE_FORMAT_ERROR } from "@/features/auth/auth-errors";

// 验证当前邮箱验证码 → 服务器签发一次性 email_change_token
export const POST = traceRoute("POST /api/account/email/verify-old", async function POST(req: Request) {
  const session = await getApiSession();
  if (!session) {
    return Response.json({ error: "未登录" }, { status: 401 });
  }
  const body = await readJsonObject(req, otpInput);
  if (body instanceof Response) return body;
  const otp = body.otp;

  if (!isOtpCode(otp)) {
    return Response.json({ error: OTP_CODE_FORMAT_ERROR }, { status: 400 });
  }

  const email = session.user.email;
  const res = await verifyStoredOtp({
    email,
    purpose: "email_change_old",
    code: otp,
  });
  if (!res.ok) {
    return accountVerificationErrorResponse(res.error);
  }

  // 记录当前用户版本，用于最终修改时的并发安全校验
  const userVersion = await getUserVersion(session.user.id);

  const token = await createChangeToken({
    userId: session.user.id,
    type: "email_change",
    payload: {
      originalEmail: email,
      userVersion,
    },
  });

  await logSecurity({
    userId: session.user.id,
    action: "EMAIL_CHANGE_OLD_VERIFIED",
  });

  return Response.json({ success: true, emailChangeToken: token });
});
