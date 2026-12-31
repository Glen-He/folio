/** 解析写请求的最外层。无效正文不能按默认设置执行写入。 */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | Response> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "请求内容格式不正确" }, { status: 400 });
  }
  return body as Record<string, unknown>;
}
