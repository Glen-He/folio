export const INVITE_CODE_LENGTH = 6;

export function normalizeInviteCode(value: string): string {
  return value.trim().toUpperCase();
}

export function inviteCodeHasValidFormat(value: string): boolean {
  const code = normalizeInviteCode(value);
  return code.length === INVITE_CODE_LENGTH && /^[0-9A-Z]+$/.test(code);
}
