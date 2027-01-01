import { submitJson } from "@/shared/json-mutation";

export const accountNetworkError = "网络异常，请重试";

/** 各验证步骤共用发送与回执规则，保留冷却、每日额度和访客提示。 */
export function verifyAccount(
  step: "password/send-otp" | "password/verify" | "password/change" |
    "email/send-old-otp" | "email/verify-old" | "email/send-new-otp" |
    "email/complete" | "deletion/send-otp",
  body?: object,
) {
  return submitJson("/api/account/" + step, "POST", body, "success");
}
