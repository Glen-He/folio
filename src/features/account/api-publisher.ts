import { authenticateApiToken } from "@/features/account/api-tokens";
import { clientIp } from "@/infrastructure/security/client-ip";
import { consumeSharedRateLimit } from "@/infrastructure/database/rate-limit";
// 令牌请求全局限速：同一用户 30 次 / 分钟（认证失败另有更严的 20 次/10 分钟）
const REQ_LIMIT = 30;
const REQ_WINDOW_MS = 60 * 1000;

export async function authenticatePublisher(req: Request) {
  const ip = clientIp(req.headers);
  const user = await authenticateApiToken(req.headers.get("authorization"), ip);
  if (!user) {
    return Response.json(
      { error: "API 令牌无效，请在「用户中心 → API 令牌」中查看或重新生成" },
      { status: 401 },
    );
  }
  const throughput = await consumeSharedRateLimit("api-v1", user.id, REQ_LIMIT, REQ_WINDOW_MS / 1000);
  if (!throughput.allowed) {
    return Response.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }

  return user;
}
