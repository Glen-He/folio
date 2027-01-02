import type { UploadFile } from "./upload-report";
import { logger } from "@/infrastructure/logging/logger";
import { createWriteStream, promises as fs } from "node:fs";
import { UPLOAD_STAGING_DIR } from "@/features/reports/storage/report-storage";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import Busboy from "busboy";
import { MAX_ZIP_BYTES } from "@/features/reports/storage/storage-limits";
import {
  ensureStorageHeadroom,
  StorageCapacityError,
} from "@/features/reports/storage/storage-capacity";
import { tryAcquireUploadLease } from "@/features/reports/upload/upload-gate";
import {
  uploadFailure,
  UploadError,
  type UploadFailure,
} from "@/features/reports/upload/upload-errors";

// multipart 头部与元信息相对文件体很小。反向代理应执行同样的上限；
// 这里在应用消费任何 body 字节前先拒绝超限请求。
export const MAX_MULTIPART_BYTES = MAX_ZIP_BYTES + 1024 * 1024;

const MAX_FIELD_BYTES = 8 * 1024;
const MAX_FIELDS = 8;

type ParsedUploadForm = {
  form: FormData;
  file: UploadFile | null;
  cleanup: () => Promise<void>;
};

type UploadParseResult =
  | { ok: true; value: ParsedUploadForm }
  | UploadFailure;

/**
 * 将受限大小的 multipart 上传流式落盘到汇报数据根目录下的私有暂存区。
 * 仅小的元信息字段保留在内存；报告文件以路径表示，用完必须调用 `cleanup()` 清理。
 */
export async function readUploadForm(req: Request): Promise<UploadParseResult> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) {
    return uploadFailure("FORM_NOT_MULTIPART");
  }

  const rawLength = req.headers.get("content-length");
  const length = rawLength ? Number(rawLength) : NaN;
  if (!Number.isSafeInteger(length) || length < 0) {
    return uploadFailure("FORM_LENGTH_REQUIRED");
  }
  if (length > MAX_MULTIPART_BYTES) {
    return uploadFailure(
      "FORM_MULTIPART_TOO_LARGE",
      {
        max: Math.round(MAX_MULTIPART_BYTES / 1024 / 1024),
      },
    );
  }
  if (!req.body) return uploadFailure("FORM_INVALID");

  let lease: Awaited<ReturnType<typeof tryAcquireUploadLease>> = null;
  let tempDir: string | null = null;
  // 仅真实文件占用上传槽与磁盘；纯元信息仍沿用相同的有界解析与校验。
  const cleanup = async () => {
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch((error) => {
      logger.warn("upload", "request staging cleanup failed", error as Error);
    });
    if (lease) await lease.release();
  };
  const form = new FormData();
  let staged: UploadFile | null = null;
  let parseError: UploadError | null = null;
  const writes: Promise<void>[] = [];
  const writing = new AbortController();

  try {
    const parser = Busboy({
      headers: Object.fromEntries(req.headers.entries()),
      limits: {
        files: 1,
        fields: MAX_FIELDS,
        // Busboy 在达到阈值时即报告截断，恰好等于业务上限的请求仍应合法。
        fieldSize: MAX_FIELD_BYTES + 1,
        fileSize: MAX_ZIP_BYTES + 1,
        parts: MAX_FIELDS + 2,
      },
    });

    parser.on("field", (name, value, info) => {
      if (info.valueTruncated) {
        parseError ??= new UploadError("FORM_FIELD_TOO_LONG");
        return;
      }
      if (form.has(name)) {
        parseError ??= new UploadError("FORM_INVALID");
        return;
      }
      form.set(name, value);
    });

    parser.on("file", (name, stream, info) => {
      if (name !== "file" || staged) {
        parseError ??= new UploadError("FORM_SINGLE_FILE_FIELD");
        stream.resume();
        return;
      }
      // 等待租约时解析器已可能收到文件结束、超限或断流事件。
      stream.on("limit", () => {
        parseError ??= new UploadError("FORM_FILE_TOO_LARGE", { max: Math.round(MAX_ZIP_BYTES / 1024 / 1024) });
      });
      stream.on("error", (error) => parser.destroy(error));
      const write = (async () => {
        try { lease = await tryAcquireUploadLease(); }
        catch { throw new UploadError("UPLOAD_UNAVAILABLE"); }
        if (!lease) throw new UploadError("UPLOAD_BUSY");
        try {
          await fs.mkdir(UPLOAD_STAGING_DIR, { recursive: true, mode: 0o700 });
          await ensureStorageHeadroom(UPLOAD_STAGING_DIR, length);
          tempDir = await fs.mkdtemp(path.join(UPLOAD_STAGING_DIR, "request-"));
        } catch (error) {
          if (error instanceof StorageCapacityError) throw error;
          throw new UploadError("FORM_STAGING_FAILED");
        }
        const filePath = path.join(tempDir, "payload");
        staged = {
          name: path.basename(info.filename || "upload.bin"),
          type: info.mimeType || "application/octet-stream",
          path: filePath,
          size: 0,
        };
        stream.on("data", (chunk: Buffer) => { if (staged) staged.size += chunk.length; });
        await pipeline(stream, createWriteStream(filePath, { flags: "wx", mode: 0o600 }), { signal: writing.signal });
      })();
      writes.push(write);
      // 异步取得租约期间让文件流保持背压；失败销毁解析器，不能留下悬挂请求。
      void write.catch((error: Error) => { stream.resume(); parser.destroy(error); });
    });

    parser.on("filesLimit", () => {
      parseError ??= new UploadError("FORM_FILES_LIMIT");
    });
    parser.on("fieldsLimit", () => {
      parseError ??= new UploadError("FORM_FIELDS_LIMIT");
    });
    parser.on("partsLimit", () => {
      parseError ??= new UploadError("FORM_PARTS_LIMIT");
    });

    const source = Readable.fromWeb(
      req.body as import("node:stream/web").ReadableStream,
    );
    await pipeline(source, parser);
    await Promise.all(writes);
    if (parseError) throw parseError;

    return { ok: true, value: { form, file: staged, cleanup } };
  } catch (error) {
    writing.abort();
    await Promise.allSettled(writes);
    await cleanup();
    if (error instanceof StorageCapacityError) return error.toFailure();
    // 仅透传结构化解析拒绝；其余内部异常一律走通用错误码，避免泄漏
    // 内部 error.message。中文文案由 Route Handler 统一生成。
    if (error instanceof UploadError) {
      return error.toFailure();
    }
    return uploadFailure("FORM_INVALID");
  }
}
