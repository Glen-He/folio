import { expect, it } from "vitest";
import { readingLink } from "./reading-link";

it("审阅与批注直达只保留当前目标及所属面板条目", () => {
  const input = "https://example.test/share/abcd1234?item=z123&preview=1&reviews=1&ri=old&at=old#find=private";
  expect(readingLink(input, { review: "r2" })).toBe("https://example.test/share/abcd1234?item=z123&r=r2");
  expect(readingLink(input, { review: "r2", annotation: "i2" })).toBe(
    "https://example.test/share/abcd1234?item=z123&r=r2&ri=i2",
  );
});

it("位置链接保留面板路径，移除其他参数和片段", () => {
  const path = "https://example.test/board/abcd1234/item/z123";
  expect(readingLink(path + "?r=r1&ri=i2#pwd=TEST", { position: "a:b" })).toBe(path + "?at=a%3Ab");
});
