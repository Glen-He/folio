import { createHash } from "node:crypto";
import { db } from "@/infrastructure/database/client";
import { consumeSharedRateLimit } from "@/infrastructure/database/rate-limit";
import { logger } from "@/infrastructure/logging/logger";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";
import { logSecurity } from "@/features/security-audit/security-log";
import {
  isAvatarJpegBytes,
  isValidAuthUserId,
} from "./profile-display";
import { ProfileError } from "./profile-errors";

/** 校验并保存客户端裁剪后的 JPEG 头像，单条 CTE 同步更新 user.image 版本地址。 */
export async function saveUserAvatar(input: {
  userId: string;
  email: string;
  contentType: string;
  bytes: Uint8Array;
  clientIp: string;
}): Promise<{ image: string }> {
  if (isGuestEmail(input.email)) {
    throw new ProfileError("AVATAR_GUEST");
  }

  const rate = await consumeSharedRateLimit(
    "account-avatar-upload",
    input.userId,
    20,
    60,
  );
  if (!rate.allowed) {
    logger.warn("account-avatar", "avatar upload rate limited", {
      userId: input.userId,
      ip: input.clientIp,
    });
    throw new ProfileError("AVATAR_RATE");
  }

  const normalizedType = input.contentType.split(";", 1)[0].trim().toLowerCase();
  if (
    normalizedType !== "image/jpeg" ||
    !isAvatarJpegBytes(input.bytes)
  ) {
    throw new ProfileError("AVATAR_INVALID");
  }

  try {
    const result = await db.query<{ image: string }>(
      `WITH saved AS (
         INSERT INTO user_avatar (user_id, content_type, data, updated_at)
         VALUES ($1, 'image/jpeg', $2, NOW())
         ON CONFLICT (user_id) DO UPDATE
           SET content_type = EXCLUDED.content_type,
               data = EXCLUDED.data,
               updated_at = NOW()
         RETURNING user_id, updated_at
       )
       UPDATE "user" AS account
       SET image = '/api/account/avatar/' || saved.user_id || '?v=' ||
           floor(extract(epoch from saved.updated_at) * 1000)::bigint::text,
           "updatedAt" = NOW()
       FROM saved
       WHERE account.id = saved.user_id
       RETURNING account.image`,
      [input.userId, Buffer.from(input.bytes)],
    );
    const image = result.rows[0]?.image;
    if (!image) {
      throw new Error("avatar update returned empty image url");
    }

    await logSecurity({
      userId: input.userId,
      action: "AVATAR_UPDATED",
      ip: input.clientIp,
    });
    return { image };
  } catch (error) {
    logger.error("account-avatar", "failed to save user avatar", error as Error, {
      userId: input.userId,
    });
    throw new ProfileError("AVATAR_SAVE");
  }
}

/** 移除当前用户自定义头像，恢复默认首字头像。 */
export async function removeUserAvatar(input: {
  userId: string;
  email: string;
  clientIp: string;
}): Promise<void> {
  if (isGuestEmail(input.email)) {
    throw new ProfileError("REMOVE_GUEST");
  }

  const rate = await consumeSharedRateLimit(
    "account-avatar-upload",
    input.userId,
    20,
    60,
  );
  if (!rate.allowed) {
    throw new ProfileError("REMOVE_RATE");
  }

  try {
    await db.query(
      `WITH removed AS (DELETE FROM user_avatar WHERE user_id = $1)
       UPDATE "user" SET image = NULL, "updatedAt" = NOW() WHERE id = $1`,
      [input.userId],
    );
  } catch (error) {
    logger.error("account-avatar", "failed to remove user avatar", error as Error, {
      userId: input.userId,
    });
    throw new ProfileError("REMOVE_FAILED");
  }

  await logSecurity({
    userId: input.userId,
    action: "AVATAR_REMOVED",
    ip: input.clientIp,
  });
}

/** 仅允许本人读取自己的头像字节与强 ETag，非本人或不存在统一返回 null（边界层返 404 防枚举）。 */
export async function readOwnedUserAvatar(input: {
  requesterId: string;
  targetUserId: string;
}): Promise<{ contentType: string; bytes: Uint8Array; etag: string } | null> {
  if (
    !isValidAuthUserId(input.targetUserId) ||
    input.requesterId !== input.targetUserId
  ) {
    return null;
  }

  const result = await db.query<{ content_type: string; data: Buffer }>(
    `SELECT content_type, data FROM user_avatar WHERE user_id = $1`,
    [input.targetUserId],
  );
  const row = result.rows[0];
  if (!row) return null;

  const bytes = new Uint8Array(row.data);
  const etag = `"${createHash("sha256").update(bytes).digest("hex")}"`;
  return { contentType: row.content_type, bytes, etag };
}
