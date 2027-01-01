import { afterEach, expect, it, vi } from "vitest";
import { submitJson } from "./json-mutation";

afterEach(() => vi.unstubAllGlobals());

it("成功需要接口声明的回执，拒绝错误状态、空响应、非对象和其他成功字段", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  for (const response of [
    new Response(null, { status: 204 }), new Response("<html>"),
    Response.json([]), Response.json({ ok: "true" }), Response.json({ success: true }),
    Response.json({ ok: true }, { status: 500 }),
  ]) {
    send.mockResolvedValueOnce(response);
    expect((await submitJson("/api/test", "DELETE")).ok).toBe(false);
  }
  send.mockResolvedValueOnce(Response.json({ success: true, retryAfter: 60 }));
  expect(await submitJson("/api/test", "POST", { field: 1 }, "success"))
    .toMatchObject({ ok: true, data: { retryAfter: 60 } });
  send.mockResolvedValueOnce(Response.json({ ok: true }));
  expect((await submitJson("/api/test", "PATCH")).ok).toBe(true);
});

it("失败保留错误与重试条件，网络中断不重放写入", async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json(
    { error: "请稍后重试", retryAfter: 20 }, { status: 429 },
  )).mockRejectedValueOnce(new DOMException("request expired", "TimeoutError"));
  vi.stubGlobal("fetch", send);
  expect(await submitJson("/api/test", "POST"))
    .toMatchObject({ ok: false, error: "请稍后重试", data: { retryAfter: 20 } });
  await expect(submitJson("/api/test", "POST")).rejects.toMatchObject({ name: "TimeoutError" });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
});
