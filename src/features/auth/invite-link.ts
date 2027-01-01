import { inviteCodeHasValidFormat, normalizeInviteCode } from "./invite-code";

/** 入口模式供服务端首屏选择页签，邀请码只写入片段。 */
export function invitationUrl(origin: string, code: string): string {
  const url = new URL("/", origin);
  url.searchParams.set("mode", "signup");
  url.hash = "invite=" + encodeURIComponent(normalizeInviteCode(code));
  return url.href;
}

/** 从邀请链接 fragment 中读取规范化的六位邀请码。 */
export function inviteCodeFromFragment(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const code = normalizeInviteCode(params.get("invite") ?? "");
  return inviteCodeHasValidFormat(code) ? code : null;
}
