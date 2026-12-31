import { Unzip, UnzipInflate } from "fflate";

import { MAX_DEPTH, MAX_FILES, MAX_PROJECT_BYTES, MAX_ZIP_BYTES } from "../storage/storage-limits";
import { zipEntryPath } from "./zip-entry";
import { uploadFileKind } from "./upload-file";

// 分块解压，按实际产出计数，不信任压缩包声明的体积。
export async function previewFiles(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  if (file.size > MAX_ZIP_BYTES) throw new Error("Preview size exceeded");
  const kind = uploadFileKind(file);
  if (!kind) throw new Error("Unsupported preview file");
  if (kind === "html") return new Map([["report.html", file]]);
  const names = new Set<string>();
  const files = new Map<string, Blob>();
  let total = 0,
    entries = 0;
  const reader = new Unzip((entry) => {
    if (entry.name.endsWith("/")) return;
    const name = zipEntryPath(entry.name, MAX_DEPTH);
    const key = name.toLocaleLowerCase("en-US");
    if (++entries > MAX_FILES || names.has(key)) throw new Error("Invalid preview entry");
    names.add(key);
    const chunks: BlobPart[] = [];
    entry.ondata = (err, data, done) => {
      if (err) throw err;
      total += data.length;
      if (total > MAX_PROJECT_BYTES) throw new Error("Preview size exceeded");
      chunks.push(data.slice());
      if (done) files.set(name, new Blob(chunks));
    };
    entry.start();
  });
  reader.register(UnzipInflate);
  for (let i = 0; i < file.size; i += 16384) {
    const next = i + 16384;
    const chunk = await file.slice(i, next).arrayBuffer();
    signal.throwIfAborted();
    reader.push(new Uint8Array(chunk), next >= file.size);
  }
  if (entries !== files.size) throw new Error("Incomplete preview");
  return files;
}
const mime: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  woff: "font/woff",
};
function path(value: string, base = "report.html") {
  const url = new URL(value, "https://preview.invalid/" + base);
  return url.origin === "https://preview.invalid"
    ? decodeURIComponent(url.pathname.slice(1))
    : "";
}
export async function previewDocument(file: File, signal: AbortSignal) {
  const files = await previewFiles(file, signal);
  const main = files.get("report.html");
  if (!main) throw new Error("Missing report entry");
  // 在惰性模板中解析。只将本地样式和图片带入无脚本、无同源权限的预览。
  const template = document.createElement("template");
  template.innerHTML = await main.text();
  const root = template.content;
  root
    .querySelectorAll("base,script,iframe,object,embed,meta,form,source")
    .forEach((e) => e.remove());
  const urls = new Map<string, Promise<string>>();
  async function asset(name: string) {
    const blob = files.get(name),
      type = mime[name.split(".").pop()!.toLowerCase()];
    if (!blob || !type) return "";
    if (!urls.has(name))
      urls.set(
        name,
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob.slice(0, blob.size, type));
        }),
      );
    return urls.get(name)!;
  }
  for (const node of root.querySelectorAll("link")) {
    signal.throwIfAborted();
    const name = path(node.getAttribute("href") || "");
    const css = files.get(name);
    if (!css || !node.relList.contains("stylesheet")) {
      node.remove();
      continue;
    }
    const sheet = document.createElement("style");
    const source = await css.text();
    for (const hit of source.matchAll(/url\(\s*['"]?([^"')\s]+)['"]?\s*\)/g)) {
      if (!hit[1].startsWith("data:")) await asset(path(hit[1], name));
    }
    const resolved = new Map(
      await Promise.all([...urls].map(async ([k, v]) => [k, await v] as const)),
    );
    sheet.textContent = source
      .replace(/url\(\s*['"]?([^"')\s]+)['"]?\s*\)/g, (m, s) =>
        s.startsWith("data:")
          ? m
          : "url(" + (resolved.get(path(s, name)) || "") + ")",
      )
      .replace(/<\/style/gi, "<\\/style");
    node.replaceWith(sheet);
  }
  root.querySelectorAll("[href],[srcset]").forEach((n) => {
    n.removeAttribute("href");
    n.removeAttribute("srcset");
  });
  for (const img of root.querySelectorAll<HTMLImageElement>("img[src]")) {
    signal.throwIfAborted();
    const src = img.getAttribute("src")!;
    if (!src.startsWith("data:")) img.src = await asset(path(src));
    img.draggable = false;
  }
  return (
    '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src ' +
    "'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:" +
    '"><style>*{scrollbar-width:none}::-webkit-scrollbar{display:none}</style>' +
    template.innerHTML
  );
}
