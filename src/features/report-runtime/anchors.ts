import type {
  AnnotationShapePayload,
  TextQuotePayload,
  SectionAnchorPayload,
} from "@/features/report-protocol/report-review-protocol";
import { docRectOf, normText, isOwnNode, scrollY } from "./document-geometry";
import { captureCamera, capturePageState } from "./camera";
import { collectTextMap, rangeForMatch } from "./text-map";
import { textMatches } from "./text-matches";
import { clamp01 } from "./shape-transform";
type Fingerprint = AnnotationShapePayload["container"];
export function getHeadings() {
  const list = [];
  let nodes = document.querySelectorAll("h2");
  if (!nodes.length) nodes = document.querySelectorAll("h1");
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (isOwnNode(el)) continue;
    const t = normText(el.textContent);
    if (!t) continue;
    list.push({
      el: el,
      sectionIndex: list.length,
      sectionTitle: t.slice(0, 120),
      elementId: el.id || "",
    });
  }
  return list;
}

/** 获取汇报全页统一舞台容器（优先 1280px 居中主舞台 .page/.wrap）。 */
function getPageStage() {
  const stage = document.querySelector(".page, .wrap");
  if (stage && !isOwnNode(stage)) {
    const r = stage.getBoundingClientRect();
    if (r.width >= 600 && r.height >= 100) return stage;
  }
  return document.body || document.documentElement;
}

/** 寻找元素所属的顶层报告卡片（始终取舞台内最外层 .card / section，避免误命中行内 article 或嵌套子卡）。 */
export function findEnclosingCard(el: Element | null) {
  if (!el || !el.closest || isOwnNode(el)) return null;
  const stage = getPageStage();
  let cur = el.nodeType === 1 ? el : el.parentElement;
  let best = null;
  while (cur && cur !== stage && cur !== document.body && cur !== document.documentElement) {
    if (!isOwnNode(cur) && cur.matches && cur.matches(".card, section")) {
      best = cur;
    }
    cur = cur.parentElement;
  }
  if (!best) return null;
  const r = best.getBoundingClientRect();
  if (r.width < 200 || r.height < 80) return null;
  return best;
}

export function findSectionContextAtY(el: Element | null, docY: number) {
  const headings = getHeadings();
  if (!headings.length) return { sectionTitle: "", sectionIndex: -1, root: document.body };
  const card = findEnclosingCard(el);
  if (card) {
    for (let i = headings.length - 1; i >= 0; i--) {
      if (card.contains(headings[i].el) && docRectOf(headings[i].el).top <= docY + 20) {
        return {
          sectionTitle: headings[i].sectionTitle,
          sectionIndex: headings[i].sectionIndex,
          root: card,
        };
      }
    }
  }
  const refY = typeof docY === "number" ? docY : el ? docRectOf(el).top : scrollY();
  let best = null;
  for (let j = 0; j < headings.length; j++) {
    const hTop = docRectOf(headings[j].el).top;
    if (hTop <= refY + 60) best = headings[j];
  }
  if (best) {
    const rootEl = findEnclosingCard(best.el) || document.body;
    return { sectionTitle: best.sectionTitle, sectionIndex: best.sectionIndex, root: rootEl };
  }
  return { sectionTitle: headings[0].sectionTitle, sectionIndex: 0, root: document.body };
}

/** 去除 <summary> 末尾随开合切换的动态状态词（如「展开 / 收起」），确保开合两态指纹一致。 */
export function cleanSummaryKey(text: string) {
  return normText(text)
    .replace(/(?:展开详情|收起详情|查看详情|展开|收起|打开|关闭|[+−-])$/, "")
    .trim();
}

export function detailsSummaryOf(el: Element | null) {
  const d = el && el.closest ? el.closest("details") : null;
  if (!d) return "";
  const s = d.querySelector(":scope > summary");
  return s ? cleanSummaryKey(s.textContent).slice(0, 140) : "";
}

function primaryClass(el: Element) {
  if (!el || typeof el.className !== "string") return "";
  const parts = el.className
    .trim()
    .split(/\s+/)
    .filter(function (c) {
      return c && c.length <= 40 && !/^(active|open|hover|focus|is-)/.test(c);
    });
  return parts.slice(0, 2).join(" ");
}

/** 静默提取绘制落点附近的 1 行语义文本（表格行、3D 分子标题或段落句），用于侧栏摘要和修订清单。 */
function extractNearbyText(primaryEl: Element | null, secondaryEl: Element | null, scopeEl: Element) {
  function textFromNode(el: Element | null) {
    if (!el || isOwnNode(el)) return "";
    const node = el.nodeType === 1 ? el : el.parentElement;
    if (!node) return "";
    // 若落在 3Dmol 画布或分子展示区，优先读取同卡片的分子标题（.profile h3）
    const molArea = node.closest && node.closest(".molecule-area, .viewer-wrap, .stage");
    if (molArea) {
      const h3 = molArea.querySelector(".profile h3, h3, .viewer-title, figcaption");
      if (h3) {
        const ht = normText(h3.textContent);
        if (ht.length >= 2) return ht.slice(0, 140);
      }
    }
    const tr = node.closest && node.closest("tr");
    if (tr && !isOwnNode(tr)) {
      const cells = tr.querySelectorAll("td,th");
      const parts = [];
      for (let i = 0; i < cells.length && parts.length < 5; i++) {
        const ct = normText(cells[i].textContent);
        if (ct) parts.push(ct.slice(0, 36));
      }
      if (parts.length) return parts.join(" · ").slice(0, 140);
    }
    const block =
      node.closest &&
      node.closest("td, th, li, .kv-grid > div, h2, h3, h4, figcaption, blockquote, p, summary");
    if (block && !isOwnNode(block)) {
      const bt =
        block.tagName === "SUMMARY" ? cleanSummaryKey(block.textContent) : normText(block.textContent);
      if (bt.length >= 2) return bt.slice(0, 140);
    }
    return "";
  }
  const hit = textFromNode(primaryEl) || textFromNode(secondaryEl);
  if (hit) return hit;
  if (scopeEl && scopeEl.tagName === "DETAILS") {
    const sum = detailsSummaryOf(scopeEl);
    if (sum) return sum.slice(0, 140);
  }
  return "";
}

/**
 * 三层抗改版锚定策略：
 * 1) 起止点均在同一展开的 <details> 内 → 锚定该折叠项（收起即隐藏，点击自动展开）；
 * 2) 起止点均在同一报告卡片（.card / section）内 → 锚定该卡片（__card__），上方卡片改版增删高度不影响下方卡片标注；
 * 3) 跨卡片、卡片间隙、页眉或页边空白 → 锚定全页舞台（__page__），全页无限制自由绘制。
 * 以上 __card__ 与 __page__ 均启用 freeCanvas，后续拖动端点或整体移动均可自由跨出卡片。
 */
export function orderAt(node: Element, y: number) {
  const r = docRectOf(findEnclosingCard(node) || getPageStage());
  return clamp01((y - r.top) / Math.max(1, r.height));
}
export function pickAnchorTarget(
  startEl: Element | null,
  endEl: Element | null,
  docY: number,
  preferEndContext?: boolean,
) {
  const d1 = startEl && !isOwnNode(startEl) ? startEl.closest("details") : null;
  const d2 = endEl && !isOwnNode(endEl) ? endEl.closest("details") : null;
  const ctxA = preferEndContext ? endEl : startEl;
  const ctxB = preferEndContext ? startEl : endEl;

  if (d1 && d1 === d2 && d1.open) {
    const cardD = findEnclosingCard(d1);
    const secD = findSectionContextAtY(d1, docY);
    const pagerD = capturePageState(cardD);
    const camD = captureCamera(startEl, endEl, d1);
    const nearD = extractNearbyText(ctxA, ctxB, d1);
    const fpD: Fingerprint = {
      sectionY: orderAt(d1, docY),
      sectionTitle: secD.sectionTitle,
      sectionIndex: secD.sectionIndex,
      containerTag: "details",
      containerClass: primaryClass(d1),
      containerIndex: 0,
      elementId: d1.id || "",
      detailsSummary: detailsSummaryOf(d1),
      rowKey: normText(ctxA?.closest?.("tr")?.querySelector("td,th")?.textContent || "").slice(0, 80),
      label: "",
    };
    Object.assign(fpD, camD);
    if (pagerD) {
      fpD.pageNumber = pagerD.pageNumber;
      fpD.pagerIndex = pagerD.pagerIndex;
    }
    if (nearD) fpD.nearbyText = nearD;
    return { el: d1, freeCanvas: false, fingerprint: fpD };
  }

  const c1 = findEnclosingCard(startEl);
  const c2 = findEnclosingCard(endEl);
  if (c1 && c1 === c2) {
    const secC = findSectionContextAtY(c1, docY);
    const pagerC = capturePageState(c1);
    const nearC = extractNearbyText(ctxA, ctxB, c1);
    const fpC: Fingerprint = {
      sectionTitle: secC.sectionTitle,
      sectionIndex: secC.sectionIndex,
      containerTag: "__card__",
      containerClass: primaryClass(c1),
      containerIndex: Math.max(0, secC.sectionIndex),
      elementId: c1.id || "",
      detailsSummary: "",
      rowKey: normText(ctxA?.closest?.("tr")?.querySelector("td,th")?.textContent || "").slice(0, 80),
      label: "",
    };
    Object.assign(fpC, captureCamera(startEl, endEl, c1));
    if (pagerC) {
      fpC.pageNumber = pagerC.pageNumber;
      fpC.pagerIndex = pagerC.pagerIndex;
    }
    if (nearC) fpC.nearbyText = nearC;
    return { el: c1, freeCanvas: true, fingerprint: fpC };
  }

  const stage = getPageStage();
  const sec = findSectionContextAtY(startEl, docY);
  const nearP = extractNearbyText(ctxA, ctxB, stage);
  const fpP: Fingerprint = {
    sectionTitle: sec.sectionTitle,
    sectionIndex: sec.sectionIndex,
    containerTag: "__page__",
    containerClass: "",
    containerIndex: 0,
    elementId: "",
    detailsSummary: "",
    rowKey: "",
    label: "",
  };
  Object.assign(fpP, captureCamera(startEl, endEl, stage));
  if (nearP) fpP.nearbyText = nearP;
  return { el: stage, freeCanvas: true, fingerprint: fpP };
}

function isPageContainer(fp: Fingerprint) {
  return Boolean(fp && (fp.containerTag === "__page__" || fp.containerTag === "body"));
}

export function resolveSectionRoot(sectionTitle: string, sectionIndex: number) {
  const hs = getHeadings();
  if (!hs.length) return document.body;
  let found =
    hs[sectionIndex] && hs[sectionIndex].sectionTitle === sectionTitle ? hs[sectionIndex] : null;
  if (!found && sectionTitle) {
    const target = normText(sectionTitle);
    for (let i = 0; i < hs.length; i++) {
      if (normText(hs[i].sectionTitle) === target) {
        found = hs[i];
        break;
      }
    }
    if (!found) {
      for (let j = 0; j < hs.length; j++) {
        if (
          normText(hs[j].sectionTitle).indexOf(target) >= 0 ||
          target.indexOf(normText(hs[j].sectionTitle)) >= 0
        ) {
          found = hs[j];
          break;
        }
      }
    }
  }
  if (!found && sectionIndex >= 0 && sectionIndex < hs.length) found = hs[sectionIndex];
  if (!found) return document.body;
  return findEnclosingCard(found.el) || found.el.parentElement || document.body;
}

export function findDetailsBySummary(summaryText: string, scope: Element | Document) {
  if (!summaryText) return null;
  const target = cleanSummaryKey(summaryText);
  if (!target) return null;
  const ds = (scope || document).querySelectorAll("details");
  for (let i = 0; i < ds.length; i++) {
    const s = ds[i].querySelector(":scope > summary");
    if (s && cleanSummaryKey(s.textContent) === target) return ds[i];
  }
  for (let j = 0; j < ds.length; j++) {
    const s2 = ds[j].querySelector(":scope > summary");
    if (!s2) continue;
    const cand = cleanSummaryKey(s2.textContent);
    if (cand && (cand.indexOf(target) >= 0 || target.indexOf(cand) >= 0)) return ds[j];
  }
  // 兜底：若摘要末尾存在其他动态标签变化，按最长公共前缀（至少 12 字符且覆盖 ≥75%）匹配
  let best = null,
    bestLen = 0;
  for (let k = 0; k < ds.length; k++) {
    const s3 = ds[k].querySelector(":scope > summary");
    if (!s3) continue;
    const c3 = cleanSummaryKey(s3.textContent);
    const lim = Math.min(c3.length, target.length);
    let p = 0;
    while (p < lim && c3[p] === target[p]) p++;
    if (p >= 12 && p >= Math.floor(target.length * 0.75) && p > bestLen) {
      bestLen = p;
      best = ds[k];
    }
  }
  return best;
}

export function resolveContainer(fp: Fingerprint, autoOpenDetails: boolean) {
  if (!fp) return null;
  if (isPageContainer(fp)) {
    return { el: getPageStage(), hiddenInDetails: false, freeCanvas: true };
  }
  if (fp.containerTag === "__card__") {
    if (fp.elementId) {
      const cardById = document.getElementById(fp.elementId);
      if (cardById && !isOwnNode(cardById))
        return { el: cardById, hiddenInDetails: false, freeCanvas: true };
    }
    const cardScope = resolveSectionRoot(fp.sectionTitle, fp.sectionIndex);
    if (cardScope && cardScope !== document.body) {
      return { el: cardScope, hiddenInDetails: false, freeCanvas: true };
    }
    return { el: getPageStage(), hiddenInDetails: false, freeCanvas: true };
  }
  let scope = resolveSectionRoot(fp.sectionTitle, fp.sectionIndex);
  if (fp.detailsSummary) {
    const det =
      findDetailsBySummary(fp.detailsSummary, scope) ||
      findDetailsBySummary(fp.detailsSummary, document);
    if (det) {
      let openedNow = false;
      if (autoOpenDetails && !det.open) {
        det.open = true;
        openedNow = true;
      }
      if (!det.open) return { el: det, hiddenInDetails: true, freeCanvas: false };
      if (fp.containerTag === "details")
        return { el: det, hiddenInDetails: false, freeCanvas: false, openedDetails: openedNow };
      scope = det;
    }
  }
  if (fp.elementId) {
    const byId = document.getElementById(fp.elementId);
    if (byId && !isOwnNode(byId)) return { el: byId, hiddenInDetails: false, freeCanvas: false };
  }
  const tag = fp.containerTag || "section";
  if (fp.rowKey && tag === "tr") {
    const rows = scope.querySelectorAll("tr");
    for (let r = 0; r < rows.length; r++) {
      const c = rows[r].querySelector("td,th");
      if (c && normText(c.textContent).indexOf(fp.rowKey) >= 0)
        return { el: rows[r], hiddenInDetails: false, freeCanvas: false };
    }
  }
  if (fp.containerClass) {
    const sel =
      tag +
      "." +
      fp.containerClass
        .split(" ")
        .filter(Boolean)
        .map(function (c) {
          return CSS && CSS.escape ? CSS.escape(c) : c;
        })
        .join(".");
    try {
      const list = scope.querySelectorAll(sel);
      if (list.length) {
        const pick = list[Math.min(Math.max(0, fp.containerIndex || 0), list.length - 1)];
        if (pick && !isOwnNode(pick)) return { el: pick, hiddenInDetails: false, freeCanvas: false };
      }
    } catch {}
  }
  const byTag = scope.querySelectorAll(tag);
  if (byTag.length) {
    const pick2 = byTag[Math.min(Math.max(0, fp.containerIndex || 0), byTag.length - 1)];
    if (pick2 && !isOwnNode(pick2)) return { el: pick2, hiddenInDetails: false, freeCanvas: false };
  }
  if (scope && scope !== document.body) return { el: scope, hiddenInDetails: false, freeCanvas: false };
  return { el: getPageStage(), hiddenInDetails: false, freeCanvas: true };
}

export function quoteContext(content: string, start: number, end: number) {
  return {
    prefix: normText(content.slice(Math.max(0, start - 128), start)).slice(-48),
    suffix: normText(content.slice(end, end + 128)).slice(0, 48),
  };
}

export function resolveTextQuote(payload: TextQuotePayload, autoOpenDetails: boolean) {
  if (!payload || !payload.exact) return null;
  let scope = resolveSectionRoot(payload.sectionTitle, payload.sectionIndex);
  if (payload.detailsSummary) {
    const det =
      findDetailsBySummary(payload.detailsSummary, scope) ||
      findDetailsBySummary(payload.detailsSummary, document);
    if (det) {
      if (autoOpenDetails && !det.open) det.open = true;
      if (!det.open) return { range: null, el: det, hiddenInDetails: true };
      scope = det;
    }
  }
  function findIn(rootEl: Element) {
    const map = collectTextMap(rootEl, false);
    const needle = normText(payload.exact);
    if (!needle) return null;
    let best = null,
      bestScore = -1;
    const prefix = normText(payload.prefix),
      suffix = normText(payload.suffix);
    // 比较两侧连续匹配的上下文，避免同一句话出现多次时总是标记第一处。
    for (const match of textMatches(map.content, needle, "g")) {
      const ctx = quoteContext(map.content, match.index, match.index + match[0].length);
      let left = 0,
        right = 0;
      while (left < prefix.length && prefix.at(-left - 1) === ctx.prefix.at(-left - 1)) left++;
      while (right < suffix.length && suffix[right] === ctx.suffix[right]) right++;
      if (left + right > bestScore) {
        bestScore = left + right;
        best = match;
      }
      if (bestScore === prefix.length + suffix.length) break;
    }
    if (!best) return null;
    const range = rangeForMatch(map.nodes, best);
    return { range: range, el: range.startContainer.parentElement, hiddenInDetails: false };
  }
  return findIn(scope) || (scope !== document.body ? findIn(document.body) : null);
}

export function resolveSectionAnchor(
  payload: Omit<SectionAnchorPayload, "elementId"> & { elementId?: string },
) {
  if (!payload) return null;
  if (payload.elementId) {
    const byId = document.getElementById(payload.elementId);
    if (byId && !isOwnNode(byId)) return byId;
  }
  const hs = getHeadings();
  const indexed = hs[payload.sectionIndex];
  if (indexed && indexed.sectionTitle === payload.sectionTitle) return indexed.el;
  if (payload.sectionTitle) {
    const t = normText(payload.sectionTitle);
    for (let i = 0; i < hs.length; i++) {
      if (normText(hs[i].sectionTitle) === t) return hs[i].el;
    }
  }
  if (payload.sectionIndex >= 0 && payload.sectionIndex < hs.length) return hs[payload.sectionIndex].el;
  return null;
}
