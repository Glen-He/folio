import { remainingTerms, reportTerms } from "./report-query";
import { createReadStream } from "node:fs";
import { realpath } from "node:fs/promises";
import path from "node:path";
import { Parser } from "htmlparser2";
import { reportContentDir } from "../storage/report-storage";
import { getReportsByUser, type DbReport } from "./reports-db";

// 按块读入口文件，不执行汇报脚本。行内元素保留原有断词，表格单元格和段落之间断开。
const excluded = new Set([
  "head",
  "script",
  "style",
  "noscript",
  "template",
  "select",
  "textarea",
  "iframe",
  "canvas",
]);
const blocks = new Set([
  "p",
  "div",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "section",
  "article",
  "li",
  "tr",
  "td",
  "th",
  "summary",
  "details",
  "header",
  "footer",
  "button",
]);
export async function extractReportText(parts: AsyncIterable<string>) {
  let text = "",
    skip = 0;
  function separator() {
    if (text && !text.endsWith(" ")) text += " ";
  }
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (
        skip ||
        excluded.has(tag) ||
        "hidden" in attrs ||
        attrs["aria-hidden"] === "true" ||
        /(?:^|;)\s*display\s*:\s*none\b/i.test(attrs.style ?? "")
      ) {
        skip++;
        return;
      }
      if (blocks.has(tag)) separator();
    },
    onclosetag(tag) {
      if (skip) {
        skip--;
        return;
      }
      if (blocks.has(tag)) separator();
    },
    ontext(value) {
      if (!skip) text += value.replace(/\s+/g, " ");
    },
  });
  for await (const part of parts) parser.write(part);
  parser.end();
  return text.replace(/ +/g, " ").trim();
}

// 只复用同一账号、同一内容版本的解析结果，每次查询都重新获取可见汇报。
const cache = new Map<string, string>();
const limit = 8 * 1024 * 1024;
let size = 0;
async function bodyFor(row: DbReport, signal: AbortSignal) {
  const key = JSON.stringify([row.user_id, row.id, row.revision_id]);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const root = await realpath(
    /* turbopackIgnore: true */ reportContentDir({
      userId: row.user_id,
      templateKey: row.template_key,
      storageKey: row.storage_key,
    }),
  );
  const file = path.join(root, "report.html");
  if ((await realpath(/* turbopackIgnore: true */ file)) !== file)
    throw new Error("Invalid report entry");
  const body = await extractReportText(
    createReadStream(/* turbopackIgnore: true */ file, {
      encoding: "utf8",
      signal,
    }),
  );
  if (!cache.has(key) && body.length <= limit) {
    while (size + body.length > limit) {
      const oldest = cache.keys().next().value!;
      size -= cache.get(oldest)!.length;
      cache.delete(oldest);
    }
    size += body.length;
    cache.set(key, body);
  }
  return body;
}

export async function searchReportBodies(
  userId: string,
  query: string,
  signal: AbortSignal,
) {
  const matches: Record<string, string[]> = {};
  const terms = reportTerms(query);
  let partial = false;
  for (const row of await getReportsByUser(userId)) {
    if (signal.aborted) break;
    try {
      const body = await bodyFor(row, signal);
      const text = body.toLowerCase();
      const rest = remainingTerms(
        {
          title: row.title,
          desc: row.description,
          tag: row.tag || "其他",
          date: row.date,
          keywords: row.keywords?.split(",") ?? [],
        },
        query,
      );
      if (!rest.every((term) => text.includes(term))) continue;
      const needle = rest[0] ?? terms[0];
      if (!needle) continue;
      const index = text.indexOf(needle);
      if (index < 0) continue;
      const snippets: string[] = [];
      for (
        let start = index;
        start >= 0 && snippets.length < 8;
        start = text.indexOf(needle, start + needle.length)
      ) {
        const from = Math.max(0, start - 12),
          to = start + needle.length + 30;
        snippets.push(
          (from ? "…" : "") +
            body.slice(from, to) +
            (to < body.length ? "…" : ""),
        );
      }
      matches[row.slug] = snippets;
    } catch {
      if (!signal.aborted) partial = true;
    }
  }
  return { matches, partial };
}
