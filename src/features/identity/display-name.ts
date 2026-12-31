// 注册时生成占位名。账号、分享和审阅统一将其视作未设置昵称。
const AUTO_GENERATED_NAME_PATTERN =
  /^user_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 已设置昵称时返回去除首尾空白的显示名，未设置时由调用方选择展示内容。 */
export function resolveCustomDisplayName(
  name: string | null | undefined,
): string | null {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed || AUTO_GENERATED_NAME_PATTERN.test(trimmed)) return null;
  return trimmed;
}
