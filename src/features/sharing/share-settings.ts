import type { ExpiryEdit, ShareExpiryDays } from "./share-expiry";

export const MAX_SHARES_PER_REPORT = 5;
export const MAX_BOARD_TITLE_LENGTH = 40;

type Settings = { disabled: boolean; hasPassword: boolean; expiresAt: string | null };

type ShareChanges = {
  title?: string;
  expiresInDays?: ShareExpiryDays;
  password?: null;
  regeneratePassword?: true;
  disabled?: boolean;
};

/** 只传用户改过的访问设置，避免覆盖另一标签页的修改或使已签发的访问凭据失效。 */
export function shareChanges(
  initial: Settings,
  expiry: ExpiryEdit,
  protectedNow: boolean,
  disabled: boolean,
): ShareChanges {
  const patch: ShareChanges = {};
  if (expiry !== "keep" && (expiry !== 0 || initial.expiresAt !== null)) {
    patch.expiresInDays = expiry;
  }
  if (protectedNow !== initial.hasPassword) {
    if (protectedNow) patch.regeneratePassword = true;
    else patch.password = null;
  }
  if (disabled !== initial.disabled) patch.disabled = disabled;
  return patch;
}
