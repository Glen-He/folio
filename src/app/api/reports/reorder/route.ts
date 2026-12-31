import { getApiSession } from "@/features/session/api-session";
import { reorderReports } from "@/features/reports/data/reports-db";
import { isOrderItem } from "@/features/reports/data/report-order";

// 拖拽持久化：日期决定分组顺序，同一天内由 items 顺序决定；
// 拖到另一日期的卡片上时，客户端会把该项目日期改成目标日期。
export async function POST(req: Request) {
  const session = await getApiSession();
  if (!session) {
    return Response.json({ error: "未登录" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const items: unknown = body?.items;
  const baseItems: unknown = body?.baseItems;
  if (
    !Array.isArray(items) ||
    !items.every(isOrderItem) ||
    !Array.isArray(baseItems) ||
    !baseItems.every(isOrderItem)
  ) {
    return Response.json({ error: "参数无效" }, { status: 400 });
  }

  const result = await reorderReports(session.user.id, items, baseItems);
  if (result.status === "mismatch") return Response.json({ error: "排序与汇报列表不匹配" }, { status: 400 });
  if (result.status === "stale") {
    return Response.json({ error: "汇报列表已更新，请刷新后重试", items: result.items }, { status: 409 });
  }
  return Response.json({ ok: true });
}
