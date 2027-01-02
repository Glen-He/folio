import { traceRoute } from "@/infrastructure/logging/trace-route";
import { registrationSettings } from "@/features/administration/registration-input";
import { readJsonObject } from "@/app/api/json-object";
import { NextResponse } from "next/server";
import { getAdminApiSession } from "@/features/administration/admin";
import { getRegistrationPolicy, updateRegistrationPolicy } from "@/features/auth/registration-policy";
import { logSecurity } from "@/features/security-audit/security-log";

export const GET = traceRoute("GET /api/admin/registration-settings", async function GET() {
  if (!(await getAdminApiSession())) {
    return NextResponse.json({ error: "无权访问管理后台" }, { status: 403 });
  }
  return NextResponse.json(await getRegistrationPolicy(), {
    headers: { "Cache-Control": "no-store" },
  });
});

export const PATCH = traceRoute(
  "PATCH /api/admin/registration-settings",
  async function PATCH(req: Request) {
    const session = await getAdminApiSession();
    if (!session) {
      return NextResponse.json({ error: "无权访问管理后台" }, { status: 403 });
    }
    const body = await readJsonObject(req, registrationSettings);
    if (body instanceof Response) return body;
    const policy = await updateRegistrationPolicy({
      enabled: body.enabled,
      inviteRequired: body.inviteRequired,
      updatedBy: session.user.id,
    });
    await logSecurity({
      userId: session.user.id,
      action: "ADMIN_REGISTRATION_POLICY_UPDATED",
    });
    return NextResponse.json(policy, {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
