import { APP_NAME } from "@/shared/brand";
import { describe, expect, it } from "vitest";
import {
  accountOtpEmail,
  type AccountOtpEmailPurpose,
} from "./account-emails";

const CASES: Array<[AccountOtpEmailPurpose, string]> = [
  ["new_email", `${APP_NAME} 新邮箱验证`],
  ["old_email", `${APP_NAME} 当前邮箱确认`],
  ["password_change", `${APP_NAME} 修改密码验证码`],
  ["account_deletion", `${APP_NAME} 删除账号验证码`],
];

describe("账号安全邮件文案", () => {
  it.each(CASES)("%s 使用对应主题并保留验证码", (purpose, subject) => {
    const email = accountOtpEmail(purpose, "123456");
    expect(email.subject).toBe(subject);
    expect(email.html).toContain("123456");
    expect(email.text).toContain("123456");
  });

  it.each(CASES)("%s 不依赖远程图片", (purpose) => {
    const email = accountOtpEmail(purpose, "123456");
    const sources = [...email.html.matchAll(/src="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(sources.every((source) => source.startsWith("cid:"))).toBe(true);
  });
});

it("业务邮件补齐验证码并使用平台验证码有效期", () => {
  const result = accountOtpEmail("password_change", "42");
  expect(result.html).toContain("000042");
  expect(result.text).toContain("000042（5 分钟内有效）");
});
