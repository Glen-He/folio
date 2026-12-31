import {
  UploadError,
  type UploadErrorArgs,
  type UploadErrorCode,
} from "@/features/reports/upload/upload-errors";

/** 解压安全限制错误：携带错误码与参数，用户文案由边界层翻译 */
type ZipUploadErrorCode = Extract<UploadErrorCode, `ZIP_${string}`>;

export class UnzipLimitError<
  C extends ZipUploadErrorCode = ZipUploadErrorCode,
> extends UploadError<C> {
  constructor(code: C, ...args: UploadErrorArgs<C>) {
    super(code, ...args);
  }
}

export function zipEntryPath(raw: string, maxDepth: number): string {
  if (!raw || raw.includes("\0")) {
    throw new UnzipLimitError("ZIP_EMPTY_PATH");
  }
  const portable = raw.replace(/\\/g, "/").replace(/\/+$/, "");
  const segments = portable.split("/");
  if (
    portable.startsWith("/") ||
    /^[A-Za-z]:/.test(portable) ||
    segments.some((segment) => !segment || segment === "." || segment === "..")
  ) {
    throw new UnzipLimitError("ZIP_PATH_INVALID", { path: raw });
  }
  const depth = segments.length - 1;
  if (depth > maxDepth) {
    throw new UnzipLimitError("ZIP_DEPTH_EXCEEDED", { max: maxDepth, path: raw });
  }
  return segments.join("/");
}
