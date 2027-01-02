import { expect, it } from "vitest";
import { currentExecution } from "./context";
import { traceRoute } from "./trace-route";
import { correlateOperation } from "./logger";

it("并发请求各自关联上下文，只记录操作指纹和路由模板", async () => {
  const id = crypto.randomUUID();
  const get = traceRoute("GET /example/[key]", async (req: Request) => {
    correlateOperation(id);
    await Promise.resolve();
    expect(currentExecution()?.requestId).not.toBe(req.headers.get("x-request-id"));
    return Response.json(currentExecution());
  });
  const requests = await Promise.all(
    [1, 2].map(async (n) => {
      const response = await get(
        new Request("https://example.test/" + n, { headers: { "x-request-id": "external" } }),
      );
      const context = await response.json();
      expect(context.route).toBe("GET /example/[key]");
      expect(response.headers.get("x-request-id")).toBe(context.requestId);
      expect(context.operationFingerprint).toMatch(/^[a-f0-9]{12}$/);
      expect(JSON.stringify(context)).not.toContain(id);
      return context;
    }),
  );
  expect(requests[0].operationFingerprint).toBe(requests[1].operationFingerprint);
  expect(requests[0].requestId).not.toBe(requests[1].requestId);
  expect(currentExecution()).toBeUndefined();
});
