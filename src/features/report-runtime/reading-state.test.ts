import { it, expect } from "vitest";
import { readState } from "./reading-state";

it("分享位置损坏时忽略可选定位，拒绝越界筛选项", () => {
  const state = {
    s: [],
    g: [],
    d: [],
    p: [2],
    q: [],
    a: [3, 20],
    key: "row",
    c: [0, [1, 2, 3, 4, 5, 6, 7, 8], "front"],
  };
  expect(readState(JSON.stringify(state))).toEqual(state);
  expect(readState(JSON.stringify({ ...state, p: [1.5] }))).toBeNull();
  expect(readState(JSON.stringify({ ...state, a: [0, "abc"], c: [0, [], ""] }))).toEqual({
    s: [],
    g: [],
    d: [],
    p: [2],
    q: [],
    key: "row",
  });
  expect(readState("null")).toBeNull();
});
