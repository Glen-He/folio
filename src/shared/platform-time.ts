const shanghaiParts = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function platformTimeParts(date: Date) {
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

/** 平台显示的日历日期与时刻统一按上海时区计算，避免服务端和浏览器跨日。 */
export function platformDate(value: string | Date) {
  const { year, month, day } = platformTimeParts(new Date(value));
  return `${year}-${month}-${day}`;
}

export function platformDateTime(value: string | Date) {
  const { year, month, day, hour, minute } = platformTimeParts(new Date(value));
  return `${year}-${month}-${day} ${hour}:${minute}`;
}
