import { db } from "@/infrastructure/database/client";
import { consumeSharedRateLimit } from "@/infrastructure/database/rate-limit";
import { logger } from "@/infrastructure/logging/logger";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";
import { logSecurity } from "@/features/security-audit/security-log";
import { validateDisplayName } from "./profile-display";
import { ProfileError } from "./profile-errors";

/** 更新正式账号昵称，含限流与安全审计。 */
export async function updateAccountDisplayName(input: {
  userId: string;
  email: string;
  name: string;
  clientIp: string;
}): Promise<{ name: string }> {
  if (isGuestEmail(input.email)) {
    throw new ProfileError("NAME_GUEST");
  }

  const check = validateDisplayName(input.name);
  if (!check.ok) {
    throw new ProfileError(check.code);
  }

  const rate = await consumeSharedRateLimit(
    "account-profile-name",
    input.userId,
    20,
    10 * 60,
  );
  if (!rate.allowed) {
    logger.warn("account-profile", "display name update rate limited", {
      userId: input.userId,
      ip: input.clientIp,
    });
    throw new ProfileError("NAME_RATE");
  }

  const result = await db.query<{ name: string }>(
    `UPDATE "user"
     SET name = $1, "updatedAt" = NOW()
     WHERE id = $2
     RETURNING name`,
    [check.value, input.userId],
  );
  if (result.rowCount !== 1 || !result.rows[0]) {
    logger.error("account-profile", "user row missing during display name update", undefined, {
      userId: input.userId,
    });
    throw new ProfileError("NAME_SAVE");
  }

  await logSecurity({
    userId: input.userId,
    action: "PROFILE_NAME_UPDATED",
    ip: input.clientIp,
  });

  return { name: result.rows[0].name };
}
