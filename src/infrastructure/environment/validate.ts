import { documentedEnvKeys } from "./schema";
import { httpOrigin, isProductionServer, serverEnv } from "./server";

const isLoopback = (hostname: string) =>
  hostname === "localhost" ||
  hostname === "127.0.0.1" ||
  hostname === "[::1]";

/** 服务器启动时的环境契约校验：任何违规直接抛错拒绝启动。 */
export function validateRuntimeEnvironment(): void {
  // 逐项触发与实际读取相同的校验，跨字段约束只在生产启动时检查。
  for (const name of documentedEnvKeys) void serverEnv[name];
  if (!isProductionServer()) return;

  const authUrl = httpOrigin(serverEnv.BETTER_AUTH_URL!, "BETTER_AUTH_URL");
  const loopback = isLoopback(authUrl.hostname);
  if (authUrl.protocol !== "https:" && !loopback) {
    throw new Error("BETTER_AUTH_URL must use HTTPS in production");
  }

  const configuredReportsOrigin = serverEnv.REPORTS_ORIGIN;
  if (!configuredReportsOrigin && !loopback) {
    throw new Error(
      "REPORTS_ORIGIN must be configured as the dedicated report content origin in production",
    );
  }
  if (configuredReportsOrigin) {
    const reportsUrl = httpOrigin(
      configuredReportsOrigin,
      "REPORTS_ORIGIN",
    );
    if (reportsUrl.protocol !== "https:" && !loopback) {
      throw new Error("REPORTS_ORIGIN must use HTTPS in production");
    }
    if (reportsUrl.pathname !== "/" || reportsUrl.search || reportsUrl.hash) {
      throw new Error("REPORTS_ORIGIN may only contain scheme, host and port");
    }
    if (!loopback && reportsUrl.hostname === authUrl.hostname) {
      throw new Error("REPORTS_ORIGIN must use a hostname distinct from the main site");
    }
  }
}
