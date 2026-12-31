import { describe, expect, it } from "vitest";
import { resolveCustomDisplayName } from "./display-name";

describe("用户显示名", () => {
  it("隐藏注册生成的占位名，保留以相同前缀开头的真实昵称", () => {
    expect(resolveCustomDisplayName("user_550e8400-e29b-41d4-a716-446655440000")).toBeNull();
    expect(resolveCustomDisplayName(" user_test ")).toBe("user_test");
  });

  it("空白或缺失返回空值，保留昵称正文", () => {
    expect(resolveCustomDisplayName(undefined)).toBeNull();
    expect(resolveCustomDisplayName("   ")).toBeNull();
    expect(resolveCustomDisplayName("  何晨光  ")).toBe("何晨光");
  });
});
