// 两种依赖检查共用生产源码范围与模块路径解析，测试夹具不进入依赖图。
import { readdirSync } from "node:fs";
import path from "node:path";

export const ROOT = process.cwd();
export const SRC = path.join(ROOT, "src");
export const SOURCE_EXTENSIONS = [".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"];

export function sourceFiles() {
  const files = [];
  const artifacts = [];
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.name === ".DS_Store") artifacts.push(file);
      else if (entry.isDirectory()) visit(file);
      else if (
        SOURCE_EXTENSIONS.includes(path.extname(entry.name)) &&
        !/\.(test|spec)\.[^.]+$/.test(entry.name)
      ) {
        files.push(file);
      }
    }
  }
  visit(SRC);
  return { files: files.sort(), artifacts };
}

export function absoluteModule(specifier, fromFile) {
  if (specifier.startsWith("@/")) return path.join(SRC, specifier.slice(2));
  if (specifier.startsWith("./") || specifier.startsWith("../"))
    return path.resolve(path.dirname(fromFile), specifier);
  return null;
}
