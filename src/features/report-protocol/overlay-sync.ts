import type { ReviewParentCommand } from "./report-review-protocol";
export type Snapshot = Extract<ReviewParentCommand, { type: "sync-state" }>;
export type LayerState = Omit<Snapshot, "type" | "theme">;
export type Delta = { type: "patch-state"; changes: Partial<LayerState> };

/** 每个文档第一次接收完整状态，后续只传发生变化的不可变字段。 */
export function overlayUpdate(previous: Snapshot | null, next: Snapshot): Snapshot | Delta | null {
  if (!previous) return next;
  const changes = Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        key !== "type" && key !== "theme" && !Object.is(previous[key as keyof Snapshot], value),
    ),
  );
  return Object.keys(changes).length ? { type: "patch-state", changes } : null;
}
