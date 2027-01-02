import { traceRoute } from "@/infrastructure/logging/trace-route";
import { reorderInput } from "@/features/reports/data/reorder-input";
import { readJsonObject } from "@/app/api/json-object";
import { getApiSession } from "@/features/session/api-session";
import { reorderReports } from "@/features/reports/data/reports-db";

// 拖拽持久化：日期决定分组顺序，同一天内由 items 顺序决定；
// 拖到另一日期的卡片上时，客户端会把该项目日期改成目标日期。
export const POST = traceRoute("POST /api/reports/reorder", async function POST(req: Request) {
  const session = await getApiSession();
  if (!session) {
    return Response.json({ error: "未登录" }, { status: 401 });
  }

  const body = await readJsonObject(req, reorderInput);
  if (body instanceof Response) return body;
  const { items, baseItems } = body;
  const result = await reorderReports(session.user.id, items, baseItems);
  if (result.status === "mismatch")
    return Response.json({ error: "排序与汇报列表不匹配" }, { status: 400 });
  if (result.status === "stale") {
    return Response.json(
      { error: "汇报列表已更新，请刷新后重试", items: result.items },
      { status: 409 },
    );
  }
  return Response.json({ ok: true });
});
