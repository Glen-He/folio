const shanghaiParts = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function partsOf(date: Date) {
  const parts = shanghaiParts.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

/** 格式化审阅时间（今天 / 同年 / 跨年自动紧凑展示）。 */
export function formatReviewTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const now = partsOf(new Date());
  const cur = partsOf(date);
  if (cur.year === now.year && cur.month === now.month && cur.day === now.day) {
    return `今天 ${cur.hour}:${cur.minute}`;
  }
  if (cur.year === now.year) {
    return `${cur.month}-${cur.day} ${cur.hour}:${cur.minute}`;
  }
  return `${cur.year}-${cur.month}-${cur.day} ${cur.hour}:${cur.minute}`;
}

/** 构造指向单条审阅记录的直达链接（复用当前汇报页面路径，仅附加 ?r=<code>）。 */
export function buildReviewDirectUrl(code: string): string {
  if (typeof window === "undefined") return `?r=${encodeURIComponent(code)}`;
  const url = new URL(window.location.href);
  url.searchParams.set("r", code);
  url.searchParams.delete("ri");
  url.searchParams.delete("reviews");
  return url.toString();
}

/** 构造指向单条批注的直达深链（保留分享面板等既有参数，以 ?r=<code>&ri=<itemId> 定位）。 */
export function buildReviewItemDirectUrl(code: string, itemId: string): string {
  if (typeof window === "undefined") {
    return `?r=${encodeURIComponent(code)}&ri=${encodeURIComponent(itemId)}`;
  }
  const url = new URL(window.location.href);
  url.searchParams.set("r", code);
  url.searchParams.set("ri", itemId);
  url.searchParams.delete("reviews");
  return url.toString();
}

export function normalizePasscodeInput(raw: string): string {
  return raw.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 4);
}
