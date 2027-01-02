import { expect, it } from "vitest";
import { shareInput, boardInput, sharePatch, boardPatch } from "./share-input";

it("单份分享与面板拒绝冲突的密码意图，移除只能显式传空值", () => {
  for (const [schema, fields] of [
    [shareInput, {}],
    [boardInput, { title: "面板" }],
  ] as const) {
    for (const password of ["", "   ", null])
      expect(schema.safeParse({ ...fields, password }).success).toBe(false);
    expect(schema.safeParse({ ...fields, password: "AB12", passwordProtected: false }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...fields, passwordProtected: true }).success).toBe(true);
    expect(schema.safeParse({ ...fields, password: "AB12" }).success).toBe(true);
  }
  for (const schema of [sharePatch, boardPatch]) {
    expect(schema.safeParse({ password: null }).success).toBe(true);
    expect(schema.safeParse({ password: "" }).success).toBe(false);
    expect(schema.safeParse({ regeneratePassword: false }).success).toBe(false);
    expect(schema.safeParse({ regeneratePassword: true, password: null }).success).toBe(false);
  }
});
