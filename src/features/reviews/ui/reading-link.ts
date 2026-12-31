type Destination =
  | { review: string; annotation?: string }
  | { position: string };

/** 复制时仅保留入口和目标，避免把搜索、提取码片段、临时预览或旧定位带入链接。 */
export function readingLink(href: string, target: Destination): string {
  const url = new URL(href);
  const item = url.searchParams.get("item");
  url.hash = "";
  url.search = "";
  if (item && url.pathname.startsWith("/share/")) url.searchParams.set("item", item);
  if ("review" in target) {
    url.searchParams.set("r", target.review);
    if (target.annotation) url.searchParams.set("ri", target.annotation);
  } else {
    url.searchParams.set("at", target.position);
  }
  return url.href;
}
