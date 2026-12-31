// 个人资料（昵称与头像）前后端共用纯规则模块：无 Node / DB 依赖。

import { resolveCustomDisplayName } from "@/features/identity/display-name";

export const MAX_DISPLAY_NAME_LENGTH = 32;
export const AVATAR_MAX_SOURCE_BYTES = 8 * 1024 * 1024;
export const AVATAR_MAX_UPLOAD_BYTES = 512 * 1024;
export const AVATAR_OUTPUT_SIZE = 256;

export const ACCEPTED_AVATAR_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

const AUTH_USER_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const OWNED_AVATAR_PATH_PATTERN = /^\/api\/account\/avatar\/[A-Za-z0-9_-]{16,64}$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u001f\u007f]/;

const graphemeSegmenter = new Intl.Segmenter("zh-CN", {
  granularity: "grapheme",
});

export function countDisplayNameChars(value: string): number {
  return [...graphemeSegmenter.segment(value)].length;
}

export function isValidAuthUserId(userId: string): boolean {
  return AUTH_USER_ID_PATTERN.test(userId);
}

/** 校验并清洗用户提交的昵称（1–32 个可见字素，禁止控制字符）。 */
export function validateDisplayName(raw: string):
  | { ok: true; value: string; count: number }
  | { ok: false; code: "NAME_EMPTY" | "NAME_CONTROL" | "NAME_LONG"; count: number } {
  const value = raw.trim();
  const count = countDisplayNameChars(value);
  if (count === 0) {
    return { ok: false, code: "NAME_EMPTY", count: 0 };
  }
  if (CONTROL_CHARS_PATTERN.test(value)) {
    return { ok: false, code: "NAME_CONTROL", count };
  }
  if (count > MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      code: "NAME_LONG",
      count,
    };
  }
  return { ok: true, value, count };
}

/** 无自定义头像时的圆形首字兜底：优先取昵称首字，否则取邮箱首字母。 */
export function accountInitial(
  name: string | null | undefined,
  email: string,
): string {
  const source = resolveCustomDisplayName(name) ?? email.trim();
  for (const { segment } of graphemeSegmenter.segment(source)) {
    return segment.toUpperCase();
  }
  return "U";
}

/** 仅接受站内固定头像路径与单一数字版本参数，拒绝外链与异常地址。 */
export function ownedAvatarPath(
  value: string | null | undefined,
): string | null {
  if (!value || value.length > 2048) return null;
  if (!OWNED_AVATAR_PATH_PATTERN.test(value.split("?", 1)[0])) return null;
  try {
    const url = new URL(value, "https://avatar.invalid");
    if (
      url.origin !== "https://avatar.invalid" ||
      url.hash ||
      !OWNED_AVATAR_PATH_PATTERN.test(url.pathname)
    ) {
      return null;
    }
    const params = [...url.searchParams];
    if (
      params.length > 1 ||
      params.some(([key, v]) => key !== "v" || !/^\d{1,20}$/.test(v))
    ) {
      return null;
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** 校验 JPEG 魔数（FF D8 FF）与上限字节数。 */
export function isAvatarJpegBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength > 3 &&
    bytes.byteLength <= AVATAR_MAX_UPLOAD_BYTES &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}
