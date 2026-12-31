import { createReadStream, createWriteStream, promises as fs } from "fs";
import path from "path";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
import unzipper from "unzipper";
import { MAX_DEPTH, MAX_FILES, MAX_PROJECT_BYTES } from "../storage/storage-limits";
import { UnzipLimitError, zipEntryPath } from "./zip-entry";

interface UnzipLimits {
  maxFiles: number;
  maxTotalBytes: number;
  maxDepth: number;
}

interface UnzipResult {
  fileCount: number;
  totalBytes: number;
}

const DEFAULT_LIMITS: UnzipLimits = {
  maxFiles: MAX_FILES,
  maxTotalBytes: MAX_PROJECT_BYTES,
  maxDepth: MAX_DEPTH,
};

function mb(n: number): string {
  return `${Math.round(n / (1024 * 1024))}MB`;
}

function assertRegularFile(file: unzipper.File): void {
  const sys = file.versionMadeBy >>> 8;
  if (sys !== 3) return;
  const ifmt = (file.externalFileAttributes >>> 16) & 0xf000;
  if (ifmt === 0xa000) {
    throw new UnzipLimitError("ZIP_SYMLINK", { path: file.path });
  }
  if (ifmt !== 0 && ifmt !== 0x8000 && ifmt !== 0x4000) {
    throw new UnzipLimitError("ZIP_SPECIAL_FILE", {
      mode: ifmt.toString(8),
      path: file.path,
    });
  }
}

/**
 * 安全解压（带背压）：先校验并累计中央目录声明的条目信息，再顺序流式落盘。
 * 所有条目共享同一字节计数器，伪造头也无法突破实时上限，且无条目滞留内存。
 */
export async function unzipStream(
  archivePath: string,
  dest: string,
  limits: Partial<UnzipLimits> = {},
): Promise<UnzipResult> {
  const L = { ...DEFAULT_LIMITS, ...limits };
  const directory = await unzipper.Open.file(archivePath);
  const names = new Set<string>();
  let declaredTotal = 0;
  let declaredFiles = 0;

  for (const file of directory.files) {
    // 中央目录用于拒绝声明为符号链接或特殊文件的包；后续 Parse 仅产出字节流，
    // 配合 createWriteStream 的 wx 创建普通文件，不会恢复 Unix 链接语义。
    // 第二遍另行校验路径、目录包含关系及实时大小，安全性不依赖两遍头部一致。
    assertRegularFile(file);
    if (file.type === "Directory") continue;
    const rel = zipEntryPath(file.path, L.maxDepth);
    const collisionKey = rel.toLocaleLowerCase("en-US");
    if (names.has(collisionKey)) {
      throw new UnzipLimitError("ZIP_DUPLICATE_PATH", { path: file.path });
    }
    names.add(collisionKey);
    declaredFiles += 1;
    if (declaredFiles > L.maxFiles) {
      throw new UnzipLimitError("ZIP_FILE_COUNT", { max: L.maxFiles });
    }
    if (!Number.isSafeInteger(file.uncompressedSize) || file.uncompressedSize < 0) {
      throw new UnzipLimitError("ZIP_SIZE_INVALID", { path: file.path });
    }
    declaredTotal += file.uncompressedSize;
    if (declaredTotal > L.maxTotalBytes) {
      throw new UnzipLimitError("ZIP_TOTAL_SIZE", { max: mb(L.maxTotalBytes) });
    }
  }

  await fs.mkdir(dest, { recursive: true });
  const parser = createReadStream(archivePath).pipe(
    unzipper.Parse({ forceStream: true }),
  ) as AsyncIterable<unzipper.Entry>;
  let total = 0;
  let count = 0;

  for await (const entry of parser) {
    if (entry.type === "Directory") {
      await entry.autodrain().promise();
      continue;
    }
    if (entry.type !== "File") {
      entry.autodrain();
      throw new UnzipLimitError("ZIP_ENTRY_TYPE", { path: entry.path });
    }
    const rel = zipEntryPath(entry.path, L.maxDepth);
    count += 1;
    if (count > L.maxFiles) {
      entry.autodrain();
      throw new UnzipLimitError("ZIP_FILE_COUNT", { max: L.maxFiles });
    }
    const out = path.resolve(dest, rel);
    const root = path.resolve(dest);
    if (!out.startsWith(root + path.sep)) {
      entry.autodrain();
      throw new UnzipLimitError("ZIP_PATH_ESCAPE", { path: entry.path });
    }
    await fs.mkdir(path.dirname(out), { recursive: true });
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        total += chunk.length;
        if (total > L.maxTotalBytes) {
          callback(new UnzipLimitError("ZIP_TOTAL_SIZE", { max: mb(L.maxTotalBytes) }));
          return;
        }
        callback(null, chunk);
      },
    });
    await pipeline(entry, limiter, createWriteStream(out, { flags: "wx" }));
  }

  return { fileCount: count, totalBytes: total };
}
