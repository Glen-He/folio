import { expect, it } from "vitest";
import { platformDate, platformDateTime } from "./platform-time";

it("账号、审阅与分享在上海跨年边界使用同一天及 24 小时制", () => {
  expect(platformDate("2026-12-31T15:59:59Z")).toBe("2026-12-31");
  expect(platformDateTime(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01 00:00");
});
