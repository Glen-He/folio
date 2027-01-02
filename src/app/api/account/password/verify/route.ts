import { traceRoute } from "@/infrastructure/logging/trace-route";
import { verifyInput } from "@/features/account/account-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import { verifyPasswordChange } from "@/features/account/verify-password-change";
import {
  AccountVerificationError,
  accountVerificationErrorResponse,
} from "@/features/account/account-verification-errors";

export const POST = traceRoute("POST /api/account/password/verify", async function POST(req: Request) {
  const session = await getApiSession();
  if (!session) return Response.json({ error: "未登录" }, { status: 401 });
  const body = await readJsonObject(req, verifyInput);
  if (body instanceof Response) return body;
  try {
    const token = await verifyPasswordChange({
      userId: session.user.id,
      email: session.user.email,
      headers: req.headers,
      method: body.method,
      password: body.method === "password" ? body.password : "",
      otp: body.method === "otp" ? body.otp : "",
    });
    return Response.json({ success: true, passwordChangeToken: token });
  } catch (error) {
    if (error instanceof AccountVerificationError) {
      return accountVerificationErrorResponse(error);
    }
    throw error;
  }
});
