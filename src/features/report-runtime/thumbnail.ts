export function compressShot(source: CanvasImageSource, w: number, h: number) {
  if (!(w > 0 && h > 0)) throw Error("Missing thumbnail dimensions");
  const scale = Math.min(1, 720 / w, 480 / h);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Missing canvas context");
  // 复杂图表优先保留可读性，超过附件上限再逐级缩小。
  for (const ratio of [1, 0.8, 0.6, 0.4]) {
    canvas.width = Math.max(1, Math.round(w * scale * ratio));
    canvas.height = Math.max(1, Math.round(h * scale * ratio));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.74, 0.58]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= 65536) return url;
    }
  }
  throw Error("Thumbnail too large");
}
export async function localShot(
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
  {
    isOwnNode,
    docRectOf,
    find3DmolViewerForNode,
    svgEl,
    drawMarks,
  }: {
    isOwnNode: (node: Element) => boolean;
    docRectOf: (
      node: Element,
    ) => Pick<DOMRect, "bottom" | "top" | "left" | "right" | "width" | "height">;
    find3DmolViewerForNode: (node: Element) => { viewer: { render?(): void } } | null;
    svgEl: (name: "svg" | "foreignObject", attrs: Record<string, string | number>) => SVGElement;
    drawMarks: (svg: SVGElement) => void;
  },
) {
  if (w > 4096 || h > 4096) throw Error("Selection too large");
  const xml = new XMLSerializer();
  let count = 0;
  function copy(node: Node): Node | null {
    if (node.nodeType === 3) return node.cloneNode();
    if (
      !(node instanceof Element) ||
      node.matches("script,style,link,template,noscript,[data-viewer-review-layer]")
    )
      return null;
    // 保留顶栏与敏感控件的占位，避免下方正文向上错位，不复制内容或值。
    const omit =
      isOwnNode(node) ||
      node.matches(
        "iframe,video,audio,object,embed,input,textarea,select,[contenteditable]:not([contenteditable=false])",
      );
    if (node.parentElement?.matches("details:not([open])") && !node.matches("summary")) return null;
    const css = getComputedStyle(node);
    if (css.display === "none" || css.visibility === "hidden" || css.opacity === "0") return null;
    const r = docRectOf(node);
    const outside = r.bottom < y || r.top > y + h || r.right < x || r.left > x + w;
    const shadow = !omit && node.namespaceURI === "http://www.w3.org/2000/svg";
    let clone = shadow ? (node.cloneNode(false) as SVGElement) : document.createElement("div");
    if (++count > 3500) throw Error("Selection too complex");
    if (shadow) {
      for (const attr of Array.from(clone.attributes)) {
        if (/^on|href|style/i.test(attr.name) || /url\(/i.test(attr.value))
          clone.removeAttribute(attr.name);
      }
    }
    if (
      !omit &&
      !shadow &&
      (node instanceof HTMLCanvasElement || node instanceof HTMLImageElement) &&
      !outside
    ) {
      const hit = find3DmolViewerForNode(node);
      if (hit && hit.viewer.render) hit.viewer.render();
      const raster = document.createElement("canvas");
      raster.width = Math.min(1440, node instanceof HTMLImageElement ? node.naturalWidth : node.width);
      raster.height = Math.min(960, node instanceof HTMLImageElement ? node.naturalHeight : node.height);
      const ctx = raster.getContext("2d");
      if (!ctx) throw Error("Missing canvas context");
      ctx.drawImage(node, 0, 0, raster.width, raster.height);
      const image = document.createElement("img");
      image.src = raster.toDataURL();
      clone = image;
    }
    const props =
      "display position left top right bottom width height margin padding border border-radius box-sizing background-color color font-family font-size font-style font-weight line-height white-space overflow overflow-wrap word-break text-align text-indent letter-spacing vertical-align flex align-items justify-content flex-direction gap grid-template-columns grid-template-rows grid-column grid-row transform transform-origin opacity fill stroke stroke-width object-fit".split(
        " ",
      );
    for (const prop of props) {
      const val = css.getPropertyValue(prop);
      if (val && !/url\(/i.test(val)) clone.style.setProperty(prop, val);
    }
    if (omit || (outside && r.height > 0 && r.width > 0)) {
      clone.style.visibility = "hidden";
      return clone;
    }
    for (const child of node.childNodes) {
      const out = copy(child);
      if (out) clone.appendChild(out);
    }
    return clone;
  }
  const body = copy(document.body);
  const svg = svgEl("svg", {
    xmlns: "http://www.w3.org/2000/svg",
    width: Math.ceil(w),
    height: Math.ceil(h),
    viewBox: [x, y, w, h].join(" "),
  });
  const area = svgEl("foreignObject", {
    x: 0,
    y: 0,
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  });
  if (!body) throw Error("Missing document body");
  area.appendChild(body);
  svg.appendChild(area);
  drawMarks(svg);
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml.serializeToString(svg));
  await image.decode();
  return compressShot(image, w, h);
}
