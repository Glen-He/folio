import { randomUUID } from "node:crypto";
import { withExecution } from "./context";
import { logger } from "./logger";

/** 路由模板来自源码。请求地址、参数、正文和外部提供的标识均不写入日志。 */
export function traceRoute<A extends unknown[], R extends Response>(
  route: string,
  handler: (...args: A) => Promise<R>,
) {
  return (...args: A): Promise<R> => {
    const requestId = randomUUID();
    return withExecution({ requestId, route }, async () => {
      const start = performance.now();
      try {
        const response = await handler(...args);
        const { status } = response;
        const durationMs = Math.round(performance.now() - start);
        // 原生重定向响应头只读，不能因为追踪失败改变业务结果。
        try {
          response.headers.set("X-Request-Id", requestId);
        } catch {
          logger.debug("http", "immutable response headers");
        }
        if (status >= 500) logger.error("http", "request failed", { status, durationMs });
        else if (status >= 400 || durationMs >= 1000)
          logger.warn("http", "request rejected or slow", { status, durationMs });
        else logger.debug("http", "request completed", { status, durationMs });
        return response;
      } catch (error) {
        logger.error("http", "handler did not return a response", {
          durationMs: Math.round(performance.now() - start),
        });
        throw error;
      }
    });
  };
}
