import { it, expect } from "vitest";
import { promises as fs } from "node:fs";
import { auth } from "@/features/auth/auth";
import { db } from "@/infrastructure/database/client";
import { initializeSchema } from "@/infrastructure/database/migrations";
import { createApiToken } from "@/features/account/api-tokens";
import { userReportsDir } from "@/features/reports/storage/report-storage";
import { POST } from "./route";
import { GET, PATCH } from "./[slug]/route";

it("令牌入口与网页共用回执、版本前提和字段约束", async () => {
  const context = await auth.$context;
  await initializeSchema(() => context.runMigrations());
  const email = `publish-${crypto.randomUUID()}@example.test`;
  const user = await context.internalAdapter.createUser(
    { name: "publish test", email, emailVerified: true },
    { method: "test" },
  );
  try {
    const result = await createApiToken(user.id, email);
    if (!("token" in result)) throw new Error("missing token");
    const authorization = "Bearer " + result.token.token;
    const url = "https://example.test/api/v1/reports";
    const write = async (
      method: "POST" | "PATCH",
      key: string,
      version?: number,
      title = "测试发布",
    ) => {
      const form = new FormData();
      form.set("title", title);
      form.set("date", "2026-09-26");
      if (method === "POST")
        form.set("file", new File(["<h1>测试发布</h1>"], "report.html", { type: "text/html" }));
      const req = new Request(url, {
        method,
        headers: { authorization, "Idempotency-Key": key },
        body: form,
      });
      req.headers.set("Content-Length", String((await req.clone().arrayBuffer()).byteLength));
      if (version) req.headers.set("If-Match", `"${version}"`);
      return req;
    };
    const key = crypto.randomUUID();
    const first = await POST(await write("POST", key));
    expect(first.status).toBe(200);
    const created = await first.json();
    const ctx = { params: Promise.resolve({ slug: created.slug }) };
    expect(await (await POST(await write("POST", key))).json()).toEqual(created);
    const read = await GET(new Request(url + "/" + created.slug, { headers: { authorization } }), ctx);
    expect(read.headers.get("etag")).toBe('"1"');
    expect(await read.json()).toMatchObject({ writeVersion: 1, snapshotId: created.snapshotId });
    const edit = crypto.randomUUID();
    expect((await PATCH(await write("PATCH", edit), ctx)).status).toBe(428);
    expect((await PATCH(await write("PATCH", edit, 1), ctx)).headers.get("etag")).toBe('"2"');
    expect((await PATCH(await write("PATCH", edit, 1, "其他内容"), ctx)).status).toBe(409);
    expect((await PATCH(await write("PATCH", crypto.randomUUID(), 1), ctx)).status).toBe(412);
  } finally {
    await db.query('DELETE FROM "user" WHERE id=$1', [user.id]);
    await fs.rm(userReportsDir(user.id), { recursive: true, force: true });
  }
}, 30000);
