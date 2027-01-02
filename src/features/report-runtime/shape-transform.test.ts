import { expect, it } from "vitest";
import { applyShapeTransform } from "./shape-transform";
import { textMatches } from "./text-matches";
it("变换不改原始坐标，卡片内裁剪和自由画布分别处理", () => {
  const point = { kind: "pin", x: 0.95, y: 0.1 } as const;
  const rect = { left: 0, top: 0, width: 100, height: 50, right: 100, bottom: 50 };
  expect(applyShapeTransform(point, "move", 0.1, -0.2, false, rect, false)).toEqual({
    kind: "pin",
    x: 1,
    y: 0,
  });
  expect(applyShapeTransform(point, "move", 0.1, -0.2, true, rect, false)).toEqual({
    kind: "pin",
    x: 1.05,
    y: -0.1,
  });
  expect(point.x).toBe(0.95);
});
it("正文匹配按字面量处理正则符号，跨行保留原始偏移", () => {
  expect([...textMatches("x [a]+\n  b", "[a]+ b", "g")].map((match) => match.index)).toEqual([2]);
});
