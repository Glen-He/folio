/**
 * 非认证输入框统一防自动填充属性：关闭浏览器历史联想，并显式声明跳过主流
 * 密码管理器（1Password、LastPass、Bitwarden、Dashlane 等），避免昵称、
 * 审阅人姓名、4 位协作密码或搜索框误弹登录凭据自动填充。
 */
export const NO_AUTOFILL_INPUT_PROPS = {
  autoComplete: "off",
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;
