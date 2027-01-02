import { traceRoute } from "@/infrastructure/logging/trace-route";
import { getApiSession } from "@/features/session/api-session";
import { cancelDeletion } from "@/features/account/account-deletion";
import { logSecurity } from "@/features/security-audit/security-log";

// 冷却期内取消删除申请
export const POST = traceRoute("POST /api/account/deletion/cancel", async function POST() {
  const session = await getApiSession();
  if (!session) {
    return Response.json({ error: "未登录" }, { status: 401 });
  }

  if (!(await cancelDeletion(session.user.id))) {
    return Response.json({ error: "删除申请不存在，或账号状态已变更" }, { status: 409 });
  }
  await logSecurity({
    userId: session.user.id,
    email: session.user.email,
    action: "deletion_cancelled",
  });
  return Response.json({ ok: true });
});
