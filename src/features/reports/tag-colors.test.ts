import { describe, expect, it } from "vitest";
import {
  DEFAULT_TAG_COLOR,
  TAG_PALETTE,
  isTagColor,
  requireTagColor,
  tagSurfaceColor,
  tagSwatchColor,
  tagTextColor,
} from "@/features/reports/tag-colors";

describe("标签色板", () => {
  it("7 色齐全，bg/text/swatch 均为合法 hex 且互不相同", () => {
    expect(TAG_PALETTE).toHaveLength(7);
    for (const c of TAG_PALETTE) {
      expect(c.bg).toMatch(/^#[0-9A-F]{6}$/i);
      expect(new Set([c.bg, c.text, c.swatch]).size).toBe(3);
    }
  });

  it("所有浅底标签的文字对比度不低于 4.5", () => {
    function luminance(hex: string) {
      const weights = [0.2126, 0.7152, 0.0722];
      return weights.reduce((sum, weight, i) => {
        const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
        const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        return sum + weight * linear;
      }, 0);
    }
    for (const { name, bg, text } of TAG_PALETTE) {
      expect(
        (luminance(tagSurfaceColor(bg)) + 0.05) / (luminance(text) + 0.05),
        name,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("默认色在色板内", () => {
    expect(isTagColor(DEFAULT_TAG_COLOR)).toBe(true);
  });

  it("isTagColor 拒绝非法值", () => {
    expect(isTagColor("#FF0000")).toBe(false);
    expect(isTagColor(null)).toBe(false);
    expect(isTagColor("")).toBe(false);
  });

  it("requireTagColor 只接受数据库色板约束允许的值", () => {
    expect(requireTagColor(DEFAULT_TAG_COLOR)).toBe(DEFAULT_TAG_COLOR);
    expect(() => requireTagColor("#FF0000")).toThrow(
      "report tag color violates database invariant",
    );
  });

  it("tagTextColor / tagSwatchColor 返回色板定义", () => {
    const blue = TAG_PALETTE.find((c) => c.name === "Blue")!;
    expect(tagTextColor(blue.bg)).toBe(blue.text);
    expect(tagSwatchColor(blue.bg)).toBe(blue.swatch);

    const teal = TAG_PALETTE.find((c) => c.name === "Teal")!;
    expect(teal.bg).toBe("#F3E8DD");
    expect(isTagColor("#F3E8DD")).toBe(true);
    expect(isTagColor("#F1F5F9")).toBe(false);
    expect(tagTextColor(teal.bg)).toBe(teal.text);
    expect(tagSurfaceColor(teal.bg)).toBe("#CCF4F1");
    expect(tagSwatchColor(teal.bg)).toBe("#22B8AE");
  });
});
