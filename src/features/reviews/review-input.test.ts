import { expect, it } from "vitest";
import { createInput, editInput, updateInput } from "./review-input";

it("明确拒绝歧义的布尔值、额外字段和不完整编辑", () => {
  for (const value of ["false", 0, null])
    expect(createInput.safeParse({ title: "审阅", ownerOnly: value }).success).toBe(false);
  expect(createInput.safeParse({ title: "审阅", ownerOnly: false }).success).toBe(true);
  expect(updateInput.safeParse({ locked: false, unknown: "" }).success).toBe(false);
  expect(editInput.safeParse({ body: "a" }).success).toBe(false);
  const expectedUpdate = new Date().toISOString();
  expect(editInput.safeParse({ expectedUpdate, undoReanchor: true, body: "a" }).success).toBe(false);
  expect(updateInput.safeParse({ passcode: "" }).success).toBe(false);
  expect(updateInput.safeParse({ passcode: null }).success).toBe(true);
  expect(editInput.safeParse({ expectedUpdate, anchorType: "", body: "a" }).success).toBe(false);
  expect(editInput.safeParse({ expectedUpdate, undoReanchor: false, body: "a" }).success).toBe(false);
  expect(editInput.safeParse({ expectedUpdate, body: "a" }).success).toBe(true);
});
