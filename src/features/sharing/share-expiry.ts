/**
 * 分享有效期档位单一来源：分享链接与分享面板共用同一组预设、同一套校验与换算。
 * 天数 0 表示永久有效；UI 下拉选项、服务端校验与到期时刻换算都从这里取，
 * 避免两处各自维护一份档位表而漂移。
 */

/** 允许的档位（天）：永久 / 1 / 7 / 30 / 90。 */
export const SHARE_EXPIRY_DAYS = [0, 1, 7, 30, 90] as const;

export type ShareExpiryDays = (typeof SHARE_EXPIRY_DAYS)[number];

export type ShareExpiryOption = { value: ShareExpiryDays; label: string };

/** 下拉选项：与 SelectMenu 的选项结构一致，两个弹窗直接复用。 */
export const SHARE_EXPIRY_OPTIONS: ShareExpiryOption[] = SHARE_EXPIRY_DAYS.map(
  (days) => ({ value: days, label: days === 0 ? "永久有效" : `${days} 天` }),
);

const DAY_MS = 24 * 60 * 60 * 1000;

/** 校验档位；不是预设值（含缺失、非整数）返回 null。 */
export function parseShareExpiryDays(value: unknown): ShareExpiryDays | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return (SHARE_EXPIRY_DAYS as readonly number[]).includes(value)
    ? (value as ShareExpiryDays)
    : null;
}

/** 档位换算为到期时刻；永久（0）返回 null。 */
export function shareExpiryDate(
  days: ShareExpiryDays,
  now = Date.now(),
): Date | null {
  return days > 0 ? new Date(now + days * DAY_MS) : null;
}

// 编辑态独立保留原到期时刻。只有主动选择期限才从提交时重新计时。
export type ExpiryEdit = ShareExpiryDays | "keep";
export function expiryLabel(value: string | null, withStatus = false) {
  if (!value) return "永久有效";
  const date = new Date(value);
  const time = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  return date.getTime() <= Date.now()
    ? (withStatus ? "已过期 · " : "") + time
    : time + " 到期";
}
export function expiryOptions(
  value: string | null,
): { value: ExpiryEdit; label: string }[] {
  return value
    ? [
        { value: "keep", label: expiryLabel(value, true) },
        ...SHARE_EXPIRY_OPTIONS,
      ]
    : SHARE_EXPIRY_OPTIONS;
}
export function availability(
  value: { disabled: boolean; expiresAt: string | null },
  now = Date.now(),
) {
  return value.disabled
    ? "已暂停"
    : value.expiresAt && Date.parse(value.expiresAt) <= now
      ? "已过期"
      : "生效中";
}
