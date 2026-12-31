import { DELETION_COOLING_DAYS } from "@/features/account/deletion-policy";
import { APP_FULL_NAME, APP_NAME } from "@/shared/brand";
import { AUTH_EMAIL_FOOTER, OTP_EXPIRY_LABEL } from "@/features/auth/auth-emails";
import { OTP_CODE_LENGTH } from "@/features/auth/otp-code";
import {
  renderOtpEmail,
  type EmailRenderResult,
  type OtpEmailContent,
} from "@/infrastructure/email/render-email";

export type AccountOtpEmailPurpose =
  | "new_email"
  | "old_email"
  | "password_change"
  | "account_deletion";

const SAFE_NOTE = "请勿向任何人透露验证码；非本人操作可忽略";

const ACCOUNT_OTP_CONTENT: Record<AccountOtpEmailPurpose, Omit<OtpEmailContent, "expiryLabel" | "codeLabel" | "footer">> = {
  new_email: {
    subject: `${APP_NAME} 新邮箱验证`,
    preheader: `${APP_NAME} 新邮箱验证码为 {code}，${OTP_EXPIRY_LABEL}。`,
    title: `${APP_FULL_NAME} · 新邮箱验证码`,
    headline: "验证新邮箱",
    context: "正在验证新的登录邮箱",
    note: SAFE_NOTE,
  },
  old_email: {
    subject: `${APP_NAME} 当前邮箱确认`,
    preheader: `${APP_NAME} 当前邮箱验证码为 {code}，${OTP_EXPIRY_LABEL}。`,
    title: `${APP_FULL_NAME} · 当前邮箱验证码`,
    headline: "确认当前邮箱",
    context: "正在验证当前登录邮箱",
    note: SAFE_NOTE,
  },
  password_change: {
    subject: `${APP_NAME} 修改密码验证码`,
    preheader: `${APP_NAME} 修改密码验证码为 {code}，${OTP_EXPIRY_LABEL}。`,
    title: `${APP_FULL_NAME} · 修改密码验证码`,
    headline: "修改登录密码",
    context: "正在修改登录密码",
    note: SAFE_NOTE,
  },
  account_deletion: {
    subject: `${APP_NAME} 删除账号验证码`,
    preheader: `${APP_NAME} 删除账号验证码为 {code}，${OTP_EXPIRY_LABEL}。`,
    title: `${APP_FULL_NAME} · 删除账号验证码`,
    headline: "确认删除账号",
    context: "正在申请删除账号",
    note: `${DELETION_COOLING_DAYS} 天内可取消，期满后永久清除`,
  },
};

/** 构建账号安全流程使用的验证码邮件。 */
export function accountOtpEmail(
  purpose: AccountOtpEmailPurpose,
  code: string,
): EmailRenderResult {
  return renderOtpEmail({ ...ACCOUNT_OTP_CONTENT[purpose], expiryLabel: OTP_EXPIRY_LABEL,
    codeLabel: "验证码", footer: AUTH_EMAIL_FOOTER,
  }, { code: code.padStart(OTP_CODE_LENGTH, "0") });
}
