/** 只提交一次。各接口显式声明成功字段，非 JSON、非对象或缺失回执均不算成功。 */
export async function submitJson(
  url: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: object,
  acknowledgement: "ok" | "success" = "ok",
) {
  const response = await fetch(url, {
    method,
    signal: AbortSignal.timeout(30_000),
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const payload: unknown = await response.json().catch(() => null);
  const data: Record<string, unknown> =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? payload as Record<string, unknown>
      : {};
  return {
    ok: response.ok && data[acknowledgement] === true,
    error: typeof data.error === "string" && data.error ? data.error : undefined,
    data,
  };
}
