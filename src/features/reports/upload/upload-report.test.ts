import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import yazl from "yazl";

const mocked = vi.hoisted(() => {
  return {
    query: vi.fn(),
  };
});

vi.mock("@/infrastructure/database/client", () => ({
  db: { query: vi.fn() },
  withStorageLocks: vi.fn(
    async (_userId: string, fn: (client: { query: typeof mocked.query; getTransactionStatus: () => string }) => unknown) =>
      fn({ query: mocked.query, getTransactionStatus: () => "I" }),
  ),
}));

import { createReport, replaceReportFile } from "@/features/reports/upload/upload-report";
import {
  REPORT_DATA_DIR,
  reportArtifactDir,
  reportArtifactsDir,
} from "@/features/reports/storage/report-storage";

describe("不可变报告替换", () => {
  const operation = { version: 1, id: crypto.randomUUID() };
  const userId = "atomic-user";
  const slug = "r_atomic";
  const oldStorageKey = "a_11111111111111111111111111111111";
  const uploadPath = path.join(REPORT_DATA_DIR, "new-report.html");

  beforeEach(async () => {
    mocked.query.mockReset();
    await fs.rm(REPORT_DATA_DIR, { recursive: true, force: true });
    await fs.mkdir(reportArtifactDir(userId, oldStorageKey), { recursive: true });
    await fs.writeFile(
      path.join(reportArtifactDir(userId, oldStorageKey), "report.html"),
      "old",
    );
    await fs.writeFile(uploadPath, "new");
  });

  afterEach(async () => {
    await fs.rm(REPORT_DATA_DIR, { recursive: true, force: true });
  });

  function baseQueries(update: () => unknown, verify: () => unknown = () => ({ rows: [] })) {
    mocked.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { command: sql };
      if (sql.includes("report_operations") || sql.includes("report_search_index")) return { rows: [] };
      if (sql.includes("SELECT size_bytes::text")) {
        return {
          rows: [
            {
              size_bytes: "3", write_version: 1,
              template_key: null,
              storage_key: oldStorageKey,
              date: "2026-08-25",
              sort_order: 0,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes("AS user_bytes")) {
        return { rows: [{ user_bytes: "3", site_bytes: "3" }], rowCount: 1 };
      }
      if (sql.includes("AS next")) return { rows: [{ next: 0 }] };
      if (sql.startsWith("SELECT version_number")) return verify();
      if (sql.includes("UPDATE reports") || sql.includes("INSERT INTO reports")) return update();
      throw new Error(`unexpected query: ${sql} ${JSON.stringify(params)}`);
    });
  }

  it("数据库指针切换失败时旧文件仍完整可用", async () => {
    baseQueries(() => {
      throw new Error("database unavailable");
    });

    const result = await replaceReportFile(userId, slug, {
      name: "report.html",
      type: "text/html",
      path: uploadPath,
      size: 3,
    }, operation);

    expect(result).toMatchObject({ ok: false, code: "REPLACE_FAILED" });
    await expect(
      fs.readFile(
        path.join(reportArtifactDir(userId, oldStorageKey), "report.html"),
        "utf8",
      ),
    ).resolves.toBe("old");
    await expect(fs.readdir(reportArtifactsDir(userId))).resolves.toEqual([
      oldStorageKey,
    ]);
  });

  const file = { name: "report.html", type: "text/html", path: uploadPath, size: 3 };
  const meta = { title: "Test", date: "2026-01-01", tag: "", tagColor: "#DBEAFE", description: "", keywords: "" };

  it.each(["create", "replace"])("提交应答丢失后按存储指针确认成功 %s", async (kind) => {
    let key = "";
    baseQueries(() => {
      key = String(mocked.query.mock.calls.at(-1)?.[1]?.[3]);
      throw new Error("response lost");
    }, () => ({ rows: [{ version_number: 2, snapshot_id: "1234abcd" }] }));
    const result = kind === "create"
      ? await createReport(userId, meta, file, operation.id)
      : await replaceReportFile(userId, slug, file, operation);
    expect(result).toMatchObject({ ok: true, versionNumber: 2, snapshotId: "1234abcd" });
    expect(mocked.query).toHaveBeenLastCalledWith(expect.stringContaining("storage_key = $2"), [userId, key]);
    expect(await fs.readFile(path.join(reportArtifactDir(userId, key), "report.html"), "utf8")).toBe("new");
  });

  it("无法判断指针是否已切换时保留两份数据，不重放写入", async () => {
    const fail = () => { throw new Error("connection lost"); };
    baseQueries(fail, fail);
    expect(await replaceReportFile(userId, slug, file, operation)).toMatchObject({ code: "UNKNOWN_RESULT" });
    expect(await fs.readdir(reportArtifactsDir(userId))).toHaveLength(2);
    expect(mocked.query.mock.calls.filter(([sql]) => sql.includes("UPDATE reports"))).toHaveLength(1);
  });

  it("成功切换后只保留数据库指向的新版本并返回快照元数据", async () => {
    let storageKey = "";
    baseQueries(() => {
      const call = mocked.query.mock.calls.at(-1);
      storageKey = String(call?.[1]?.[3]);
      return { rows: [{ version_number: 2, snapshot_id: call?.[1]?.[5] }], rowCount: 1 };
    });

    const result = await replaceReportFile(userId, slug, {
      name: "report.html",
      type: "text/html",
      path: uploadPath,
      size: 3,
    }, operation);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.versionNumber).toBe(2);
      expect(result.snapshotId).toMatch(/^[0-9a-f]{8}$/);
      expect(result.contentSha256).toMatch(/^[0-9a-f]{64}$/);
    }
    await expect(
      fs.access(reportArtifactDir(userId, oldStorageKey)),
    ).rejects.toThrow();
    await expect(
      fs.readFile(path.join(reportArtifactDir(userId, storageKey), "report.html"), "utf8"),
    ).resolves.toBe("new");
  });

  it("拒绝引用已下线 /platform/ 公共资源的 HTML 并保持旧文件不动", async () => {
    await fs.writeFile(
      uploadPath,
      '<script defer src="/platform/echarts.42f8329d989b6f65.min.js"></script>',
    );

    const result = await replaceReportFile(userId, slug, {
      name: "report.html",
      type: "text/html",
      path: uploadPath,
      size: 72,
    }, operation);

    expect(result).toMatchObject({
      ok: false,
      code: "UPLOAD_PLATFORM_ASSET_FORBIDDEN",
      params: { path: "report.html" },
    });
    expect(mocked.query).not.toHaveBeenCalled();
    await expect(
      fs.readFile(
        path.join(reportArtifactDir(userId, oldStorageKey), "report.html"),
        "utf8",
      ),
    ).resolves.toBe("old");
  });

  it("拒绝 ZIP 附页（如 evidence.html）引用已下线 /platform/ 资源并指出具体文件", async () => {
    const zipPath = path.join(REPORT_DATA_DIR, "with-bad-subpage.zip");
    await new Promise<void>((resolve, reject) => {
      const zip = new yazl.ZipFile();
      zip.addBuffer(Buffer.from("<html><body>ok</body></html>"), "report.html");
      zip.addBuffer(
        Buffer.from('<script defer src="/platform/echarts.min.js"></script>'),
        "evidence.html",
      );
      zip.end();
      const chunks: Buffer[] = [];
      zip.outputStream.on("data", (c: Buffer) => chunks.push(c));
      zip.outputStream.on("error", reject);
      zip.outputStream.on("end", () => {
        void fs.writeFile(zipPath, Buffer.concat(chunks)).then(resolve, reject);
      });
    });
    const stat = await fs.stat(zipPath);

    const result = await replaceReportFile(userId, slug, {
      name: "report.zip",
      type: "application/zip",
      path: zipPath,
      size: stat.size,
    }, operation);

    expect(result).toMatchObject({
      ok: false,
      code: "UPLOAD_PLATFORM_ASSET_FORBIDDEN",
      params: { path: "evidence.html" },
    });
    expect(mocked.query).not.toHaveBeenCalled();
  });
});
