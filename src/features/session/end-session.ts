import {
  internalAuthBaseUrl,
  internalAuthHeaders,
} from "@/infrastructure/auth/internal-auth-request";
import { logger } from "@/infrastructure/logging/logger";
import { AUTH_PROOF_HEADER, internalAuthProof } from "@/infrastructure/security/internal-auth-proof";
import { auth } from "@/features/auth/auth";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";
import { destroyGuestUser } from "@/features/guest/guest-sandbox";
import { EndSessionError } from "./end-session-errors";

type EndSessionResult = {
  setCookies: string[];
};

/**
 * 游客先销毁临时账号与沙箱。所有会话由 Better Auth 按实际配置撤销 Cookie。
 */
export async function endSession(input: {
  requestUrl: string;
  headers: Headers;
}): Promise<EndSessionResult> {
  const session = await auth.api.getSession({ headers: input.headers });
  const guestId =
    session && isGuestEmail(session.user.email) ? session.user.id : null;

  if (guestId) {
    try {
      await destroyGuestUser(guestId);
    } catch (error) {
      logger.error(
        "end-session",
        "failed to destroy guest sandbox",
        error as Error,
        { guestId },
      );
      throw new EndSessionError();
    }
  }

  const baseUrl = internalAuthBaseUrl(input.requestUrl);
  const headers = internalAuthHeaders(input.headers);
  headers.set(
    AUTH_PROOF_HEADER.endSession,
    internalAuthProof("end-session", headers.get("cookie") ?? ""),
  );
  try {
    const response = await auth.handler(
      new Request(`${baseUrl}/api/auth/sign-out`, {
        method: "POST",
        headers,
        body: "{}",
      }),
    );
    await response.text();
    if (!response.ok) {
      logger.error("end-session", "server-side sign-out failed", {
        status: response.status,
      });
      throw new EndSessionError();
    }
    return {
      setCookies: response.headers.getSetCookie(),
    };
  } catch (error) {
    if (!(error instanceof EndSessionError)) {
      logger.error("end-session", "server-side sign-out threw", error as Error);
    }
    throw new EndSessionError();
  }
}
