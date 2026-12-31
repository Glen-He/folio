import { httpOrigin, serverEnv } from "@/infrastructure/environment/server";

export function applicationOrigin(): string {
  return httpOrigin(serverEnv.BETTER_AUTH_URL ?? "http://localhost:3000", "BETTER_AUTH_URL").origin;
}

/**
 * 生产环境由 REPORTS_ORIGIN 指向独立、无 Cookie 的内容域；本地开发未配置时
 * 回退到主站 origin，避免要求开发机额外配置 DNS/反向代理。
 */
export function reportsOrigin(): string {
  const configured = serverEnv.REPORTS_ORIGIN;
  return configured
    ? httpOrigin(configured, "REPORTS_ORIGIN").origin
    : applicationOrigin();
}

export function reportDocumentUrl(capability: string): string {
  return new URL(
    `/report/${encodeURIComponent(capability)}/report.html`,
    reportsOrigin(),
  ).href;
}

export function reportSnapshotDownloadUrl(capability: string): string {
  return new URL(
    `/report/${encodeURIComponent(capability)}/download`,
    reportsOrigin(),
  ).href;
}

/** 从可信反代头还原浏览器实际访问的 origin。 */
export function requestOrigin(req: Request): string {
  const requestUrl = new URL(req.url);
  // 与主站代理层一致：仅使用反代覆盖后的 Host，缺失时使用请求 URL。
  const host = req.headers.get("host") || requestUrl.host;
  const forwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const proto = forwardedProto || requestUrl.protocol.slice(0, -1);

  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return "";
  }
}

export function isReportOriginRequest(req: Request): boolean {
  return requestOrigin(req) === reportsOrigin();
}
