export type Filters = { s: number[]; g: number[]; q: string[]; widgets?: unknown; sort?: unknown };
type PositionState = Filters & {
  p: number[];
  d: number[];
  key?: string;
  open?: string[];
  a?: [number, number];
  c?: [number, number[], string];
};

function indices(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= 200 &&
    value.every((n) => Number.isInteger(n) && n >= -1 && n <= 10000)
  );
}

/** 位置可来自外部分享。可选定位信息损坏时仍可按章节和偏移恢复。 */
export function readState(value: unknown): PositionState | null {
  if (typeof value !== "string" || value.length > 2400) return null;
  let data: unknown;
  try {
    data = JSON.parse(value);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const { p, s, g, d, q, key, open, a, c, widgets, sort } = data as Record<string, unknown>;
  if (
    !indices(p) ||
    !indices(s) ||
    !indices(g) ||
    !indices(d) ||
    !Array.isArray(q) ||
    q.length > 200 ||
    !q.every((t) => typeof t === "string" && t.length <= 120)
  )
    return null;
  const state: PositionState = { p, s, g, d, q, widgets, sort };
  if (typeof key === "string") state.key = key;
  if (Array.isArray(open) && open.every((t) => typeof t === "string")) state.open = open;
  if (
    Array.isArray(a) &&
    Number.isInteger(a[0]) &&
    a[0] >= 0 &&
    Number.isFinite(a[1]) &&
    Math.abs(a[1]) < 50000
  )
    state.a = [a[0], a[1]];
  if (
    Array.isArray(c) &&
    Number.isInteger(c[0]) &&
    c[0] >= 0 &&
    Array.isArray(c[1]) &&
    c[1].length === 8 &&
    c[1].every(Number.isFinite) &&
    typeof c[2] === "string"
  )
    state.c = [c[0], c[1], c[2]];
  return state;
}
