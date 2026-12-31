import { withSessionLocks } from "@/infrastructure/database/client";
import { consumeSharedRateLimit } from "@/infrastructure/database/rate-limit";
import { logger } from "@/infrastructure/logging/logger";
import { AUTH_PROOF_HEADER, internalAuthProof } from "@/infrastructure/security/internal-auth-proof";
import {
  internalAuthBaseUrl,
  internalAuthHeaders,
} from "@/infrastructure/auth/internal-auth-request";
import { auth } from "./auth";
import { RegistrationError } from "./registration-errors";
import {
  redeemRegistrationInvite,
  validateRegistrationInvite,
} from "./registration-invites";
import {
  getRegistrationPolicy,
  registrationInternalProof,
} from "./registration-policy";

/** 串行完成 OTP 建号、初始密码设置、邀请码核销与会话签发，失败时执行补偿清理。 */
export async function registerAccount(input: {
  email: string;
  otp: string;
  password: string;
  inviteCode: string;
  clientIp: string;
  requestUrl: string;
  headers: Headers;
}): Promise<{ setCookies: string[] }> {
  const rate = await consumeSharedRateLimit("register", input.clientIp, 10, 10 * 60);
  if (!rate.allowed) throw new RegistrationError("REGISTRATION_RATE_LIMIT");

  const lockKey = `registration:${input.email.toLowerCase()}`;
  return withSessionLocks([lockKey], async (client) => {
    // 注册关闭时对所有邮箱返回同一结果；邀请码是否真实存在延后到
    // OTP 验证通过后再校验，避免未认证请求在查账号前探测邀请码。
    const policy = await getRegistrationPolicy(client);
    if (!policy.enabled) {
      throw new RegistrationError("REGISTRATION_CLOSED");
    }
    const before = await client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE lower(email) = lower($1) LIMIT 1`,
      [input.email],
    );
    const userExisted = before.rows[0] !== undefined;

    const otpHeaders = internalAuthHeaders(input.headers);
    otpHeaders.set(
      AUTH_PROOF_HEADER.registration,
      registrationInternalProof(input.email, "sign-in"),
    );
    let otpResponse: Response;
    try {
      otpResponse = await auth.handler(
        new Request(
          `${internalAuthBaseUrl(input.requestUrl)}/api/auth/sign-in/email-otp`,
          {
            method: "POST",
            headers: otpHeaders,
            body: JSON.stringify({ email: input.email, otp: input.otp, name: "" }),
          },
        ),
      );
    } catch (error) {
      logger.error("register", "email otp sign-in failed", error as Error);
      throw new RegistrationError("REGISTRATION_FAILED");
    }
    const otpData = (await otpResponse.clone().json().catch(() => null)) as
      | { user?: { id?: string }; token?: string; code?: string }
      | null;
    if (!otpResponse.ok) {
      throw new RegistrationError("AUTH_REGISTRATION_REJECTED", {
        authCode: otpData?.code ?? null,
      });
    }

    let createdUserId = otpData?.user?.id;
    if (!userExisted && !createdUserId) {
      const created = await client.query<{ id: string }>(
        `SELECT id FROM "user" WHERE lower(email) = lower($1) LIMIT 1`,
        [input.email],
      );
      createdUserId = created.rows[0]?.id;
    }
    const setCookies = otpResponse.headers.getSetCookie();
    const sessionName = (await auth.$context).authCookies.sessionToken.name;
    const sessionCookie = setCookies
      .map((cookie) => cookie.split(";")[0])
      .find((cookie) => cookie.startsWith(`${sessionName}=`));
    const sessionToken = otpData?.token ?? null;

    try {
      if (!sessionCookie) throw new RegistrationError("REGISTRATION_FAILED");

      // 邮箱归属已验证，才允许查邀请码。已有账号不受邀请码策略影响。
      if (!userExisted) {
        if (!createdUserId) throw new RegistrationError("REGISTRATION_FAILED");
        if (policy.inviteRequired && !input.inviteCode) {
          throw new RegistrationError("INVITE_REQUIRED");
        }
        if (input.inviteCode && !(await validateRegistrationInvite(input.inviteCode, client))) {
          throw new RegistrationError("INVITE_INVALID");
        }
      }

      const passwordHeaders = internalAuthHeaders(input.headers, sessionCookie);
      passwordHeaders.set(
        AUTH_PROOF_HEADER.setPassword,
        internalAuthProof("set-password", passwordHeaders.get("cookie") ?? ""),
      );
      try {
        await auth.api.setPassword({
          body: { newPassword: input.password },
          headers: passwordHeaders,
        });
      } catch (error) {
        const authError = error as { body?: { code?: string }; code?: string };
        if ((authError.body?.code ?? authError.code) !== "PASSWORD_ALREADY_SET") throw error;
      }

      if (!userExisted && createdUserId && input.inviteCode) {
        const redeemed = await redeemRegistrationInvite({
          client, code: input.inviteCode, userId: createdUserId,
        });
        if (!redeemed) throw new RegistrationError("INVITE_INVALID");
      }
    } catch (error) {
      // 只在持锁的原连接上补偿。核销已经提交但回执丢失时，保留账号和归因。
      // 无法确认数据库状态时不换连接重试删除，未交付的登录会话单独清理。
      if (!userExisted && createdUserId) {
        await client.query(
          `DELETE FROM "user" WHERE id = $1 AND NOT EXISTS (
             SELECT 1 FROM registration_invite_redemptions WHERE user_id = $1
           )`,
          [createdUserId],
        );
      }
      if (sessionToken) {
        await client.query(`DELETE FROM "session" WHERE token = $1`, [sessionToken]);
      }
      if (error instanceof RegistrationError) throw error;
      logger.error("register", "failed to complete registration", error as Error);
      throw new RegistrationError("REGISTRATION_FAILED");
    }
    return { setCookies };
  });
}
