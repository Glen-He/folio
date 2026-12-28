"use client";

import { normalizePasscodeInput } from "./review-format-time";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { ToggleSwitch } from "@/shared/ui/toggle-switch";

const PASSCODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 生成 4 位易辨识大写字母数字密码。 */
function generateClientPasscode(): string {
  const limit = 256 - (256 % PASSCODE_ALPHABET.length);
  const buf = new Uint8Array(16);
  let out = "";
  while (out.length < 4) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < 4; i += 1) {
      if (buf[i]! < limit) {
        out += PASSCODE_ALPHABET[buf[i]! % PASSCODE_ALPHABET.length];
      }
    }
  }
  return out;
}

/** 未修改的密码不回传，null 仅表示明确关闭。清空正在编辑的密码不能取消保护。 */
export type ReviewPasscodeDraft = string | null | undefined;

export function passcodeError(value: ReviewPasscodeDraft) {
  return typeof value === "string" && value.length !== 4
    ? "请输入 4 位字母或数字"
    : "";
}
export function ReviewPasscodeRow({
  value,
  hasPassword = false,
  disabled = false,
  onChange,
}: {
  value: ReviewPasscodeDraft;
  hasPassword?: boolean;
  disabled?: boolean;
  onChange: (value: ReviewPasscodeDraft) => void;
}) {
  const enabled = value !== null;
  return (
    <div className="review-option-row">
      <span className="type-label">4 位密码</span>
      <div className="flex items-center gap-2">
        <input
          aria-label="审阅密码"
          className="review-passcode type-code"
          type="text"
          {...NO_AUTOFILL_INPUT_PROPS}
          spellCheck={false}
          autoCapitalize="characters"
          maxLength={4}
          placeholder={
            !enabled ? "未开启" : value === undefined ? "已设置" : "4 位"
          }
          value={value ?? ""}
          disabled={disabled || !enabled}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) =>
            onChange(normalizePasscodeInput(event.target.value))
          }
        />
        <button
          type="button"
          className="btn-pill-sm btn-pill-fit"
          disabled={disabled || !enabled}
          aria-label="换一组审阅密码"
          onClick={() => onChange(generateClientPasscode())}
        >
          换一组
        </button>
        <ToggleSwitch
          checked={enabled}
          disabled={disabled}
          label="4 位密码保护"
          onChange={(checked) => {
            if (!checked) onChange(null);
            else onChange(hasPassword ? undefined : generateClientPasscode());
          }}
        />
      </div>
    </div>
  );
}
