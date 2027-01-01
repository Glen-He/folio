import { APP_FULL_NAME, APP_NAME } from "@/shared/brand";
import { OTP_CODE_LENGTH } from "@/shared/otp-code";
import { OTP_TTL_SECONDS } from "@/features/auth/otp-policy";
import {
  renderOtpEmail,
  renderResetPasswordEmail,
  type EmailRenderResult,
  type OtpEmailContent,
  type ResetPasswordEmailContent,
} from "@/infrastructure/email/render-email";

export const AUTH_EMAIL_FOOTER = `${APP_FULL_NAME} · 自动发送，请勿回复`;
export const OTP_EXPIRY_LABEL = `${OTP_TTL_SECONDS / 60} 分钟内有效`;

const SAFE_NOTE = "请勿向任何人透露验证码；非本人操作可忽略";

const LOGIN_OTP_CONTENT: OtpEmailContent = {
  subject: `${APP_NAME} 登录验证码`,
  expiryLabel: OTP_EXPIRY_LABEL,
  codeLabel: "验证码",
  footer: AUTH_EMAIL_FOOTER,
  preheader: `${APP_NAME} 登录验证码为 {code}，${OTP_EXPIRY_LABEL}。`,
  title: `${APP_FULL_NAME} · 登录验证码`,
  headline: "登录验证码",
  context: `正在登录 ${APP_FULL_NAME}`,
  note: SAFE_NOTE,
};

const RESET_PASSWORD_CONTENT: ResetPasswordEmailContent = {
  subject: `${APP_NAME} 重置登录密码`,
  footer: AUTH_EMAIL_FOOTER,
  preheader: "请点击邮件中的链接重置登录密码，1 小时内有效。",
  title: `${APP_FULL_NAME} · 重置密码`,
  headline: "重置登录密码",
  context: "请点击下方按钮设置新密码",
  buttonLabel: "设置新密码",
  expiryLabel: "链接 1 小时内有效",
  fallbackIntro: "请通过以下链接设置新密码（1 小时内有效）：",
  safetyNote: "非本人操作请忽略，账号安全不受影响",
};

/** 构建登录或注册流程使用的验证码邮件。 */
export function loginOtpEmail(code: string): EmailRenderResult {
  return renderOtpEmail(LOGIN_OTP_CONTENT, { code: code.padStart(OTP_CODE_LENGTH, "0") });
}

/** 构建密码重置链接邮件。 */
export function resetPasswordEmail(url: string): EmailRenderResult {
  return renderResetPasswordEmail(RESET_PASSWORD_CONTENT, { url });
}
