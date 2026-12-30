import { remainingTerms, reportTerms, type ReportMatch } from "./report-query";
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
  "dt",
  "dd",
]);
type Index = {
  body: string;
  sources: {
    id: string;
    text: string;
    entry?: boolean;
    code?: string;
    name?: string;
  }[];
  size: number;
};

export async function extractReportIndex(
  parts: AsyncIterable<string>,
): Promise<Index> {
  const sources: Index["sources"] = [];
  let meta: Partial<Index["sources"][number]> = {};
  let sourceId = "",
    before = "",
    size = 0;
  const normalize = (s: string) => s.replace(/ +/g, " ").trim();
  let text = "",
    skip = 0;
  function separator() {
    if (text && !text.endsWith(" ")) text += " ";
  }
  const parser = new Parser({
    onopentag(tag, attrs) {
      // 具名来源和动态条目单独索引，不改变正文命中序号。
      if (
        !skip &&
        !sourceId &&
        tag === "template" &&
        ("data-report-source" in attrs || "data-report-entry" in attrs) &&
        attrs.id &&
        attrs.id.length <= 160
      ) {
        before = text;
        sourceId = attrs.id;
        const code = attrs["data-source-id"] ?? "",
          name = attrs["data-name"] ?? "";
        meta = { entry: "data-report-entry" in attrs, code, name };
        text = code + " " + name + " ";
        return;
      }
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
      if (sourceId && tag === "template") {
        sources.push({ ...meta, id: sourceId, text: normalize(text) });
        size += text.length + sourceId.length + 64;
        text = before;
        sourceId = "";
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
  return { body: normalize(text), sources, size: size + text.length };
}

// 只复用同一账号、同一内容版本的解析结果，每次查询都重新获取可见汇报。
const cache = new Map<string, Index>();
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
  const body = await extractReportIndex(
    createReadStream(/* turbopackIgnore: true */ file, {
      encoding: "utf8",
      signal,
    }),
  );
  if (!cache.has(key) && body.size <= limit) {
    while (size + body.size > limit) {
      const oldest = cache.keys().next().value!;
      size -= cache.get(oldest)!.size;
      cache.delete(oldest);
    }
    size += body.size;
    cache.set(key, body);
  }
  return body;
}

export async function searchReportBodies(
  userId: string,
  query: string,
  signal: AbortSignal,
) {
  const matches: Record<string, ReportMatch[]> = {};
  const terms = reportTerms(query);
  let partial = false;
  for (const row of await getReportsByUser(userId)) {
    if (signal.aborted) break;
    try {
      const { body, sources } = await bodyFor(row, signal);

      const rest = remainingTerms(
        {
          slug: row.slug,
          title: row.title,
          desc: row.description,
          tag: row.tag || "其他",
          date: row.date,
          keywords: row.keywords?.split(",") ?? [],
        },
        query,
      );
      const records = row.display_mode === "frame" ? sources : [];
      const found = matchReport(body, records, rest, terms);
      if (found.length) matches[row.slug] = found;
    } catch {
      if (!signal.aborted) partial = true;
    }
  }
  return { matches, partial };
}

export function matchReport(
  body: string,
  sources: Index["sources"],
  rest: string[],
  terms: string[],
) {
  const text = body.toLowerCase();
  const snippets: ReportMatch[] = [];
  const required = rest.length ? rest : terms;
  const needle = required[0];
  if (!needle) return snippets;
  const excerpt = (value: string, start: number, term: string) => {
    const from = Math.max(0, start - 12),
      to = start + term.length + 30;
    return (
      (from ? "…" : "") + value.slice(from, to) + (to < value.length ? "…" : "")
    );
  };
  const missing = rest.filter((term) => !text.includes(term));
  const candidates = sources.map((source) => {
    const lower = source.text.toLowerCase();
    const hits = required.filter((term) => lower.includes(term));
    const code = source.code?.toLowerCase(),
      name = source.name?.toLowerCase();
    const rank = hits.some(
      (t) =>
        code === t ||
        code?.split("_")[0] === t ||
        (/^(10\.|\d{6,}$)/.test(t) && lower.split(/\s+/).includes(t)),
    )
      ? 0
      : hits.some((t) => t === name)
        ? 1
        : hits.some((t) => name?.includes(t) || code?.includes(t))
          ? 2
          : 4;
    return { ...source, lower, hits, rank };
  });
  if (!missing.every((term) => candidates.some((s) => s.lower.includes(term))))
    return snippets;
  // 多词优先显示同条来源，其余按文中顺序。正文跳转的序号只按正文计。
  const records = candidates
    .filter((s) => s.hits.length)
    .sort((a, b) => b.hits.length - a.hits.length || a.rank - b.rank);
  const sourceHits: ReportMatch[] = records.slice(0, 8).map((s) => {
    const term = s.hits[0];
    return {
      ...(s.entry ? { entryId: s.id } : { sourceId: s.id }),
      rank: s.rank,
      snippet:
        (s.entry ? "条目 · " : "来源 · ") +
        excerpt(s.text, s.lower.indexOf(term), term),
    };
  });
  const index = text.indexOf(needle);
  const count = sourceHits.length ? 4 : 8;
  for (
    let start = index;
    start >= 0 && snippets.length < count;
    start = text.indexOf(needle, start + needle.length)
  ) {
    snippets.push({ snippet: excerpt(body, start, needle) });
  }
  if (!sourceHits.length) return snippets;
  if (missing.length || !snippets.length || (sourceHits[0].rank ?? 5) <= 2)
    return [...sourceHits, ...snippets].slice(0, 8);
  return [
    snippets[0],
    sourceHits[0],
    ...snippets.slice(1),
    ...sourceHits.slice(1),
  ].slice(0, 8);
}
