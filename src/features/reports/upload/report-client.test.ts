import { afterEach, expect, it, vi } from "vitest";
import { createReport, updateReport } from "./report-client";
import { DEFAULT_TAG_COLOR } from "../tag-colors";

afterEach(() => vi.unstubAllGlobals());
it("客户端仅在原目标、写入版本和文件回执均匹配时确认提交", async () => {
  const values = {
    title: "汇报",
    date: "2026-09-12",
    keywords: "",
    description: "",
    tag: "",
    tagColor: DEFAULT_TAG_COLOR,
    displayMode: "frame" as const,
  };
  const slug = "r_1234abcd";
  const key = crypto.randomUUID();
  const file = new File(["<main>正文</main>"], "report.html");
  const reply = (writeVersion: number, target = slug) =>
    vi.stubGlobal("fetch", async () => Response.json({ ok: true, slug: target, writeVersion }));
  reply(1);
  expect((await createReport(values, file, key)).ok).toBe(false);
  expect((await updateReport(slug, values, null, key, 1)).ok).toBe(false);
  reply(2, "r_1234abce");
  expect((await updateReport(slug, values, null, key, 1)).ok).toBe(false);
  reply(2);
  expect((await updateReport(slug, values, null, key, 1)).ok).toBe(true);
});
