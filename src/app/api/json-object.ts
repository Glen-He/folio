import type { ZodType } from "zod";

/** 未知字段、错误类型和异常正文都在调用业务前拒绝。 */
export async function readJsonObject<T>(request: Request, schema: ZodType<T>): Promise<T | Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  return parsed.success ? parsed.data : Response.json({ error: "请求内容格式不正确" }, { status: 400 });
}
