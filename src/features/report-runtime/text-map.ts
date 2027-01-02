import { excludedTextTags, textBlockTags } from "@/features/report-protocol/report-text";
import { isOwnNode } from "./document-geometry";
export const pagerSel = ".pages,.catalog-pages";
export function collectTextMap(scope: Element, search?: boolean) {
  // 只给查找加入换行边界，既有划词锚点仍使用原字符偏移。
  const walk = document.createTreeWalker(
    scope,
    search ? NodeFilter.SHOW_ALL : NodeFilter.SHOW_TEXT,
    search
      ? function (n) {
          if (n.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
          if (!(n instanceof Element)) return NodeFilter.FILTER_SKIP;
          if (
            isOwnNode(n) ||
            n.matches(
              "" + excludedTextTags.join(",") + ",dialog,[data-dynamic-table],[aria-hidden=true]",
            ) ||
            ((n instanceof HTMLElement || n instanceof SVGElement) && n.style.display === "none")
          )
            return NodeFilter.FILTER_REJECT;
          // 分页组件通过 hidden 隐藏未选页，定位命中时再展开。
          if (
            n.hasAttribute("hidden") &&
            !n.closest(".card,section,article")?.querySelector(pagerSel) &&
            !n.parentElement?.closest(".card,section")?.querySelector(pagerSel)
          )
            return NodeFilter.FILTER_REJECT;
          return n.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
      : null,
  );
  const nodes = [];
  let content = "",
    node,
    block;
  while ((node = walk.nextNode())) {
    if (!(node instanceof Text)) {
      content += " ";
      continue;
    }
    const p = node.parentElement;
    if (!p || (!search && (isOwnNode(p) || p.closest("" + excludedTextTags.join(",") + "")))) continue;
    const next = p.closest(
      search
        ? "" + textBlockTags.join(",") + ""
        : "p,div,h1,h2,h3,h4,h5,h6,section,article,li,tr,td,th,summary,details,header,footer,button",
    );
    if (next !== block && content) content += " ";
    block = next;
    nodes.push({ node: node, at: content.length });
    content += node.data;
  }
  return { nodes, content };
}
export function rangeForMatch(
  nodes: ReturnType<typeof collectTextMap>["nodes"],
  match: RegExpExecArray,
) {
  const start = match.index,
    end = start + match[0].length;
  const first = nodes.findLast((n) => n.at <= start),
    last = nodes.findLast((n) => n.at < end);
  if (!first || !last) throw Error("Invalid text range");
  const range = new Range();
  range.setStart(first.node, start - first.at);
  range.setEnd(last.node, end - last.at);
  return range;
}
