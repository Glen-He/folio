import { expect, it } from "vitest";
import { overlayUpdate } from "./overlay-sync";

it("重载重发快照，悬停仅发变化，重复同步无需消息", () => {
  const state = {
    type: "sync-state",
    enabled: true,
    canAnnotate: true,
    showMarks: true,
    tool: "pointer",
    color: "danger",
    currentItemId: null,
    activeItemId: null,
    items: [],
    draftAnchor: null,
  } as const;
  const initial = { ...state, items: [] };
  expect(overlayUpdate(null, initial)).toBe(initial);
  const hovered = { ...initial, hoveredItemId: "a" };
  expect(overlayUpdate(initial, hovered)).toEqual({
    type: "patch-state",
    changes: { hoveredItemId: "a" },
  });
  expect(overlayUpdate(hovered, { ...hovered })).toBeNull();
  expect(overlayUpdate(null, hovered)).toBe(hovered);
});
