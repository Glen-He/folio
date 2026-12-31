import { platformTimeParts } from "@/shared/platform-time";

/** 格式化审阅时间（今天 / 同年 / 跨年自动紧凑展示）。 */
export function formatReviewTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const now = platformTimeParts(new Date());
  const cur = platformTimeParts(date);
  if (cur.year === now.year && cur.month === now.month && cur.day === now.day) {
    return `今天 ${cur.hour}:${cur.minute}`;
  }
  if (cur.year === now.year) {
    return `${cur.month}-${cur.day} ${cur.hour}:${cur.minute}`;
  }
  return `${cur.year}-${cur.month}-${cur.day} ${cur.hour}:${cur.minute}`;
}
