import { afterEach, expect, it, vi } from "vitest";
import { postCreateReviewItem } from "./review-client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("断线、恢复草稿和重新授权沿用原操作，成功后允许另一次相同提交", async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("location", { pathname: "/view/r_example" });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  const ids: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      ids.push(new Headers(init.headers).get("Idempotency-Key")!);
      if (ids.length === 1) throw new TypeError("disconnected");
      if (ids.length === 2) return Response.json({ error: "需要解锁" }, { status: 403 });
      return Response.json({ item: { id: "i", updatedAt: new Date().toISOString(), replies: [] } });
    }),
  );
  const input = {
    category: "suggestion" as const,
    body: " 初稿 ",
    anchor: {
      anchorType: "section" as const,
      anchorPayload: { sectionTitle: "标题", sectionIndex: 0, elementId: "a" },
    },
  };
  expect((await postCreateReviewItem("first", "rev", "abc", input)).ok).toBe(false);
  expect([...store.values()].join("")).not.toContain("初稿");
  vi.resetModules();
  const client = await import("./review-client");
  const retry = () =>
    client.postCreateReviewItem("second", "rev", "abc", {
      ...input,
      body: "初稿",
      anchor: {
        anchorType: "section",
        anchorPayload: { elementId: "a", sectionIndex: 0, sectionTitle: "标题" },
      },
    });
  expect((await retry()).ok).toBe(false);
  expect((await retry()).ok).toBe(true);
  expect(store.size).toBe(0);
  expect((await retry()).ok).toBe(true);
  expect(ids[0]).toBeTruthy();
  expect(ids.slice(1, 3)).toEqual([ids[0], ids[0]]);
  expect(ids[3]).not.toBe(ids[0]);
});
