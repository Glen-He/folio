import { traceRoute } from "@/infrastructure/logging/trace-route";
import { profileInput } from "@/features/account/account-input";
import { readJsonObject } from "@/app/api/json-object";
import { ProfileError, profileErrorResponse } from "@/features/account/profile-errors";
import { getApiSession } from "@/features/session/api-session";
import { clientIp } from "@/infrastructure/security/client-ip";
import { updateAccountDisplayName } from "@/features/account/manage-profile";

export const PATCH = traceRoute("PATCH /api/account/profile", async function PATCH(request: Request) {
  const session = await getApiSession();
  if (!session) {
    return Response.json({ error: "未登录" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const body = await readJsonObject(request, profileInput);
  if (body instanceof Response) return body;

  try {
    const result = await updateAccountDisplayName({
      userId: session.user.id,
      email: session.user.email,
      name: body.name,
      clientIp: clientIp(request.headers),
    });
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ProfileError) return profileErrorResponse(error.code);
    throw error;
  }
});
