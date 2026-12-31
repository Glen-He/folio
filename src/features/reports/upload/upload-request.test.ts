import { dirname } from "node:path";
import { existsSync } from "node:fs";
import { UPLOAD_STAGING_DIR } from "@/features/reports/storage/report-storage";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/reports/upload/upload-gate", () => ({
  tryAcquireUploadLease: vi.fn(async () => ({ release: vi.fn(async () => {}) })),
}));
import { MAX_MULTIPART_BYTES, readUploadForm } from "@/features/reports/upload/upload-request";
import { tryAcquireUploadLease } from "./upload-gate";
import { uploadFailureResponse } from "@/features/reports/upload/upload-errors";

describe("readUploadForm", () => {
  async function fileRequest(title = "report", fields = 1) {
    const form = new FormData();
    form.set("title", title);
    for (let i = 1; i < fields; i++) form.set(`field-${i}`, "value");
    form.set("file", new Blob(["<html>report</html>"], { type: "text/html" }), "report.html");
    const encoded = new Request("http://local/upload", { method: "POST", body: form });
    const body = await encoded.arrayBuffer();
    return new Request(encoded.url, { method: "POST", body, headers: {
      "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength),
    } });
  }

  it("真实文件才取得租约，成功后清理文件并释放", async () => {
    const release = vi.fn(async () => {});
    vi.mocked(tryAcquireUploadLease).mockResolvedValueOnce({ release });
    const result = await readUploadForm(await fileRequest());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.file?.size).toBe(19);
    const staging = dirname(result.value.file!.path);
    expect(dirname(staging)).toBe(UPLOAD_STAGING_DIR);
    expect(existsSync(staging)).toBe(true);
    expect(release).not.toHaveBeenCalled();
    await result.value.cleanup();
    expect(existsSync(staging)).toBe(false);
    expect(release).toHaveBeenCalledOnce();
  });

  it("允许八个字段与一个文件，按 UTF-8 字节数拒绝超限字段", async () => {
    const title = "中".repeat(2730) + "ab";
    const result = await readUploadForm(await fileRequest(title, 8));
    expect(result.ok).toBe(true);
    if (result.ok) {
      try {
        expect(result.value.form.get("title")).toBe(title);
      } finally {
        await result.value.cleanup();
      }
    }
    expect(await readUploadForm(await fileRequest(title + "c"))).toMatchObject({ code: "FORM_FIELD_TOO_LONG" });
    expect(await readUploadForm(await fileRequest(title, 9))).toMatchObject({ code: "FORM_FIELDS_LIMIT" });
  });

  it("文件租约繁忙时及时拒绝，不悬挂解析流", async () => {
    vi.mocked(tryAcquireUploadLease).mockResolvedValueOnce(null);
    expect(await readUploadForm(await fileRequest())).toMatchObject({ ok: false, code: "UPLOAD_BUSY" });
  });

  it("在解析前拒绝错误类型、缺失长度和超限请求", async () => {
    const wrongType = await readUploadForm(
      new Request("http://local/upload", { method: "POST", body: "x" }),
    );
    expect(wrongType.ok).toBe(false);
    if (!wrongType.ok) expect(uploadFailureResponse(wrongType).status).toBe(415);

    const noLength = await readUploadForm(
      new Request("http://local/upload", {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x" },
      }),
    );
    expect(noLength.ok).toBe(false);
    if (!noLength.ok) expect(uploadFailureResponse(noLength).status).toBe(411);

    const tooLarge = await readUploadForm(
      new Request("http://local/upload", {
        method: "POST",
        headers: {
          "content-type": "multipart/form-data; boundary=x",
          "content-length": String(MAX_MULTIPART_BYTES + 1),
        },
      }),
    );
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(uploadFailureResponse(tooLarge).status).toBe(413);
  });

  it("解析有效 multipart 表单", async () => {
    vi.mocked(tryAcquireUploadLease).mockClear();
    const boundary = "multipart-test-boundary";
    const body = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="title"',
      "",
      "Weekly report",
      `--${boundary}--`,
      "",
    ].join("\r\n");
    const result = await readUploadForm(
      new Request("http://local/upload", {
        method: "POST",
        headers: {
          "content-type": `multipart/form-data; boundary=${boundary}`,
          "content-length": String(Buffer.byteLength(body)),
        },
        body,
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.form.get("title")).toBe("Weekly report");
      expect(tryAcquireUploadLease).not.toHaveBeenCalled();
      await result.value.cleanup();
    }
  });
});
