import { REVIEW_ACCESS_HEADER } from "./review-protocol";
import { cookies, headers } from "next/headers";
import { serverEnv } from "@/infrastructure/environment/server";
import { clientIp } from "@/infrastructure/security/client-ip";
import { logger } from "@/infrastructure/logging/logger";
import {
  authorizeReviewAccess,
  enforceReviewWriteRateLimit,
  reviewUnlockCookieName,
  reviewUnlockProof,
  type AuthorizedReviewContext,
} from "./review-access";
import { ReviewError, reviewErrorResponse } from "./review-errors";

export function isSecureRequest(req: Request): boolean {
  try {
    return new URL(serverEnv.BETTER_AUTH_URL ?? req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function setReviewUnlockCookie(
  req: Request,
  code: string,
  reviewId: string,
  accessEpoch: number,
): Promise<void> {
  const jar = await cookies();
  jar.set(reviewUnlockCookieName(code), reviewUnlockProof(reviewId, accessEpoch), {
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: "lax",
    path: "/",
    // 跨页、同浏览会话内保持解锁；密码变更会递增 access_epoch 立即失效旧凭证。
  });
}

export async function clearReviewUnlockCookie(
  req: Request,
  code: string,
): Promise<void> {
  const jar = await cookies();
  jar.set(reviewUnlockCookieName(code), "", {
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function withReviewRoute(
  req: Request,
  options: { write?: boolean },
  handler: (args: {
    ctx: AuthorizedReviewContext;
    ip: string;
    getCookie: (name: string) => string | undefined;
  }) => Promise<Response>,
): Promise<Response> {
  try {
    const token = req.headers.get(REVIEW_ACCESS_HEADER);
    const ctx = await authorizeReviewAccess(token);
    const ip = clientIp(await headers());
    if (options.write) {
      await enforceReviewWriteRateLimit(ip);
    }
    const jar = await cookies();
    const getCookie = (name: string) => jar.get(name)?.value;
    return await handler({ ctx, ip, getCookie });
  } catch (err) {
    if (err instanceof ReviewError) {
      const mapped = reviewErrorResponse(err.code, err.params);
      const responseHeaders: Record<string, string> = {
        "Cache-Control": "no-store",
      };
      if (mapped.retryAfter !== undefined) {
        responseHeaders["Retry-After"] = String(mapped.retryAfter);
      }
      return Response.json(
        { error: mapped.message, code: err.code },
        { status: mapped.status, headers: responseHeaders },
      );
    }
    logger.error("reviews-api", "unexpected error in review route", err as Error);
    return Response.json(
      { error: "服务暂时不可用，请稍后重试" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
