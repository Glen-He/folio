import { MAX_DISPLAY_NAME_LENGTH } from "./profile-display";

const errors = {
  NAME_EMPTY: [400, "请输入昵称"],
  NAME_CONTROL: [400, "昵称不能包含换行或控制字符"],
  NAME_LONG: [400, `昵称最多 ${MAX_DISPLAY_NAME_LENGTH} 个字符`],
  NAME_GUEST: [403, "游客模式不支持修改昵称"],
  NAME_RATE: [429, "昵称修改过于频繁，请稍后再试"],
  NAME_SAVE: [500, "昵称保存失败，请重试"],
  AVATAR_GUEST: [403, "游客模式不支持上传头像"],
  AVATAR_RATE: [429, "头像更新过于频繁，请稍后再试"],
  AVATAR_INVALID: [400, "头像必须是 512 KB 以内的 JPEG 图片"],
  AVATAR_SAVE: [500, "头像保存失败，请稍后重试"],
  REMOVE_GUEST: [403, "游客模式不支持移除头像"],
  REMOVE_RATE: [429, "头像操作过于频繁，请稍后再试"],
  REMOVE_FAILED: [500, "移除头像失败，请稍后重试"],
} as const;

type ProfileErrorCode = keyof typeof errors;

export class ProfileError extends Error {
  constructor(readonly code: ProfileErrorCode) {
    super(`profile operation rejected: ${code}`);
    this.name = "ProfileError";
  }
}

export function profileErrorCopy(code: ProfileErrorCode): string {
  return errors[code][1];
}

export function profileErrorResponse(code: ProfileErrorCode): Response {
  const [status, error] = errors[code];
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const PROFILE_FAILURE = {
  network: "网络异常，请重试",
  upload: "头像上传失败，请稍后重试",
  uploadNetwork: "头像上传失败，请检查网络后重试",
  uploadTimeout: "上传超时，请检查网络后重试",
  remove: "网络异常，移除头像失败",
} as const;
