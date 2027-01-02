import { authorizeReportResource } from "../serving/authorize-report-resource";
import { initializeSchema } from "@/infrastructure/database/migrations";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { initializeGuestSandbox } from "@/features/guest/guest-sandbox";
import { auth } from "@/features/auth/auth";
import { db } from "@/infrastructure/database/client";
import { REPORT_DISPLAY_MODE } from "@/infrastructure/database/migrations/027-report-display-mode";
import { getReportBySlug } from "../data/reports-db";
import { userReportsDir } from "../storage/report-storage";
import { createReport, replaceReportFile, type UploadFile } from "./upload-report";
import { updateReportMeta } from "./update-report-meta";
import { deleteReport } from "./delete-report";
import { createReportShare, findValidShare } from "@/features/sharing/report-share";
import { createShareBoard, setBoardMembership, updateShareBoard } from "@/features/sharing/share-board";
import { findPublicBoardReport, findPublicShareBoard } from "@/features/sharing/public-share-board";

const op = (version: number) => ({ version, id: crypto.randomUUID() });

describe("展示模式存储与分享", () => {
  let userId = "";
  let inputDir = "";
  let file: UploadFile;
  const email = `display-mode-${crypto.randomUUID()}@example.test`;
  const meta = {
    title: "网页测试",
    date: "2026-09-26",
    tag: "",
    tagColor: "#DBEAFE",
    description: "",
    keywords: "",
  };

  beforeAll(async () => {
    const context = await auth.$context;
    await initializeSchema(() => context.runMigrations());
    userId = (
      await context.internalAdapter.createUser(
        { name: "Display mode test", email, emailVerified: true },
        { method: "test" },
      )
    ).id;
    inputDir = await fs.mkdtemp(path.join(os.tmpdir(), "mode-input-"));
    const html = "<!doctype html><html><body>website</body></html>";
    file = {
      name: "site.html",
      type: "text/html",
      path: path.join(inputDir, "site.html"),
      size: Buffer.byteLength(html),
    };
    await fs.writeFile(file.path, html);
  }, 30_000);

  afterAll(async () => {
    if (userId) {
      await db.query('DELETE FROM "user" WHERE id = $1', [userId]);
      await fs.rm(userReportsDir(userId), { recursive: true, force: true });
    }
    if (inputDir) await fs.rm(inputDir, { recursive: true, force: true });
  });

  it("换版保留已授权读取和原分享入口，旧资源凭证不能开始新读取", async () => {
    const created = await createReport(userId, meta, file, crypto.randomUUID());
    if (!created.ok) throw new Error("creation failed");
    const row = await getReportBySlug(userId, created.slug);
    if (!row) throw new Error("missing report");
    const share = await createReportShare({
      userEmail: email,
      userId,
      slug: created.slug,
      passwordProtected: false,
    });
    const grant = {
      reportId: row.id,
      revisionId: row.revision_id,
      epoch: row.capability_epoch,
      source: { kind: "owner" as const },
      expiresAt: Date.now() / 1000 + 600,
    };
    const lease = await authorizeReportResource(grant);
    if (!lease) throw new Error("missing lease");
    try {
      const updated = await replaceReportFile(userId, created.slug, file, op(1));
      expect(updated.ok).toBe(true);
      expect(await fs.readFile(path.join(lease.contentDir, "report.html"), "utf8")).toBe(
        await fs.readFile(file.path, "utf8"),
      );
      expect(await authorizeReportResource(grant)).toBeNull();
      expect(await findValidShare(share.token!)).toMatchObject({ reportId: row.id });
    } finally {
      lease.releaseLease();
    }
    await expect
      .poll(() =>
        fs.stat(lease.contentDir).then(
          () => true,
          () => false,
        ),
      )
      .toBe(false);
  });

  it("迁移为存量记录回填 frame，并拒绝未知模式", async () => {
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      // 临时表遮蔽正式表，直接验证同一迁移 SQL 对存量数据的效果。
      await client.query("CREATE TEMP TABLE reports (id TEXT PRIMARY KEY) ON COMMIT DROP");
      await client.query("INSERT INTO reports (id) VALUES ('existing')");
      for (const statement of REPORT_DISPLAY_MODE.statements) await client.query(statement);
      expect((await client.query("SELECT display_mode FROM reports")).rows[0].display_mode).toBe(
        "frame",
      );
      await expect(client.query("UPDATE reports SET display_mode = 'unknown'")).rejects.toMatchObject({
        code: "23514",
      });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("删除后的发布回执不能继续返回成功或重建已删除的汇报", async () => {
    const key = crypto.randomUUID();
    const create = () => createReport(userId, meta, file, key);
    const first = await create();
    if (!first.ok) throw new Error("creation failed");
    const operation = op(1);
    const change = () => updateReportMeta(userId, first.slug, meta, operation);
    expect(await change()).toMatchObject({ writeVersion: 2 });
    expect(await deleteReport(userId, first.slug)).toMatchObject({ ok: true });
    expect(await create()).toMatchObject({ code: "REPORT_NOT_FOUND" });
    expect(await change()).toMatchObject({ code: "REPORT_NOT_FOUND" });
    expect(await getReportBySlug(userId, first.slug)).toBeFalsy();
  });

  it("并发重放只生成一次快照，旧编辑与异内容重放不能覆盖当前汇报", async () => {
    const key = crypto.randomUUID();
    const create = () => createReport(userId, meta, file, key);
    const [a, b] = await Promise.all([create(), create()]);
    expect(a).toEqual(b);
    if (!a.ok) throw new Error("creation failed");
    expect(await createReport(userId, { ...meta, title: "不同内容" }, file, key)).toMatchObject({
      code: "KEY_CONFLICT",
    });
    const edit = op(1);
    const write = () => updateReportMeta(userId, a.slug, meta, edit);
    const result = await write();
    expect(result).toMatchObject({ writeVersion: 2 });
    expect(await write()).toEqual(result);
    expect(await replaceReportFile(userId, a.slug, file, op(1))).toMatchObject({
      code: "WRITE_CONFLICT",
    });
    const next = op(2);
    const publish = () => replaceReportFile(userId, a.slug, file, next);
    const updated = await publish();
    expect(updated).toMatchObject({ versionNumber: 2, writeVersion: 3 });
    expect(await publish()).toEqual(updated);
    expect(await write()).toEqual(result);
    expect(await updateReportMeta(userId, a.slug, meta, op(2))).toMatchObject({
      code: "WRITE_CONFLICT",
    });
    const { searchReportBodies } = await import("../data/report-search");
    const search = () => searchReportBodies(userId, "website", new AbortController().signal);
    expect((await search()).matches[a.slug]).toBeDefined();
    await db.query(
      "DELETE FROM report_search_index WHERE report_id = (SELECT id FROM reports WHERE user_id=$1 AND slug=$2)",
      [userId, a.slug],
    );
    expect((await search()).matches[a.slug]).toBeDefined();
  });

  it("上传、编辑与文件替换正确保存模式；模式切换使旧 capability 失效", async () => {
    const created = await createReport(userId, meta, file, crypto.randomUUID());
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("test report creation failed");
    expect((await getReportBySlug(userId, created.slug))?.display_mode).toBe("frame");
    expect(
      await updateReportMeta(userId, created.slug, { ...meta, displayMode: "bare" }, op(1)),
    ).toMatchObject({ ok: true });
    let report = await getReportBySlug(userId, created.slug);
    expect(report).toMatchObject({ display_mode: "bare", capability_epoch: 1 });
    expect(await updateReportMeta(userId, created.slug, meta, op(2))).toMatchObject({ ok: true });
    expect(await replaceReportFile(userId, created.slug, file, op(3))).toMatchObject({ ok: true });
    const replaced = await getReportBySlug(userId, created.slug);
    expect(replaced?.display_mode).toBe("bare");
    expect(replaced?.revision_id).not.toBe(report?.revision_id);
    expect(
      await updateReportMeta(userId, created.slug, { ...meta, displayMode: "invalid" }, op(4)),
    ).toMatchObject({ code: "META_DISPLAY_MODE_INVALID" });
    expect((await getReportBySlug(userId, created.slug))?.display_mode).toBe("bare");
    expect(
      await replaceReportFile(userId, created.slug, file, op(4), { ...meta, displayMode: "frame" }),
    ).toMatchObject({ ok: true });
    report = await getReportBySlug(userId, created.slug);
    expect(report?.display_mode).toBe("frame");
  });

  it("并发初始化只生成一组游客模板，私有快照和新建共用上传额度", async () => {
    const context = await auth.$context;
    const guest = await context.internalAdapter.createUser(
      {
        name: "Guest sandbox",
        email: `sandbox-${crypto.randomUUID()}@example.test`,
        emailVerified: true,
      },
      { method: "test" },
    );
    try {
      const first = await Promise.all([
        initializeGuestSandbox(guest.id, 30),
        initializeGuestSandbox(guest.id, 60),
      ]);
      expect(first[0]).toEqual(first[1]);
      const { rows } = await db.query<{ slug: string }>(
        "SELECT slug FROM reports WHERE user_id = $1 AND template_key IS NOT NULL",
        [guest.id],
      );
      expect(rows).toHaveLength(5);
      const { slug } = rows[0];
      expect(await replaceReportFile(guest.id, slug, file, op(1))).toMatchObject({
        ok: true,
        versionNumber: 1,
      });
      expect(await createReport(guest.id, meta, file, crypto.randomUUID())).toMatchObject({
        code: "GUEST_UPLOAD_LIMIT",
      });
      expect(await replaceReportFile(guest.id, rows[1].slug, file, op(1))).toMatchObject({
        code: "GUEST_UPLOAD_LIMIT",
      });
      expect(await replaceReportFile(guest.id, slug, file, op(2))).toMatchObject({
        ok: true,
        versionNumber: 2,
      });
    } finally {
      await db.query('DELETE FROM "user" WHERE id = $1', [guest.id]);
      await fs.rm(userReportsDir(guest.id), { recursive: true, force: true });
    }
  });

  it("网页沿用分享过期、面板停用、成员移除与报告删除规则", async () => {
    const created = await createReport(
      userId,
      { ...meta, displayMode: "bare" },
      file,
      crypto.randomUUID(),
    );
    if (!created.ok) throw new Error("test website creation failed");
    const share = await createReportShare({
      userEmail: "owner@example.test",
      userId,
      slug: created.slug,
      passwordProtected: false,
    });
    expect(share.token).toMatch(/^[a-z0-9]{8}$/);
    expect(await findValidShare(share.token!)).toMatchObject({ displayMode: "bare" });
    await db.query("UPDATE report_shares SET expires_at = NOW() - INTERVAL '1 second' WHERE id = $1", [
      share.id,
    ]);
    expect(await findValidShare(share.token!)).toBeNull();
    const board = await createShareBoard(userId, "网页面板", null, null, null, created.slug);
    expect(board.token).toMatch(/^[a-z0-9]{8}$/);
    const publicBoard = await findPublicShareBoard(board.token!);
    const itemId = publicBoard!.items[0].id;
    expect(publicBoard!.items[0].displayMode).toBe("bare");
    expect(await findPublicBoardReport(board.token!, itemId)).toMatchObject({ displayMode: "bare" });
    await updateShareBoard(userId, board.id, { disabled: true });
    expect(await findPublicBoardReport(board.token!, itemId)).toBeNull();
    await updateShareBoard(userId, board.id, {
      disabled: false,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(await findPublicBoardReport(board.token!, itemId)).toBeNull();
    await updateShareBoard(userId, board.id, { expiresAt: null });
    await setBoardMembership(userId, board.id, created.slug, false);
    expect(await findPublicBoardReport(board.token!, itemId)).toBeNull();
    const liveShare = await createReportShare({
      userEmail: "owner@example.test",
      userId,
      slug: created.slug,
      passwordProtected: false,
    });
    expect(await deleteReport(userId, created.slug)).toMatchObject({ ok: true });
    expect(await findValidShare(liveShare.token!)).toBeNull();
  });
});
