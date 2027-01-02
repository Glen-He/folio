// 报告文档渲染（登录态查看页与分享页共用）。
//
// 架构：报告文件通过 /report/<cap>/ 虚拟目录原样输出（capability 即访问凭证，
// 见 features/reports/report-capability.ts），浏览器按文档 URL 原生解析一切相对引用；
// 汇报所需第三方脚本（echarts、3Dmol 等）全部自包含在 ./assets/ 目录内，
// 确保分享下载的离线 ZIP 双击 report.html 即可完整运行。平台不改写用户资源路径。
// 本模块的后处理与路径无关：汇报展示剥离模板自带报告头、注入 PDF/系统头桥接与
// 滚动条样式；网页发布保持原文。

import { Parser } from "htmlparser2";
import type { DisplayMode } from "@/features/reports/display-mode";
import { REPORT_SANDBOX_TOKENS } from "@/features/reports/serving/report-security";
import { runtimeScript } from "./runtime-script";

// 报告文档统一 CSP：
// - sandbox：即使被直接在标签页打开，也降级为 opaque origin
//   （无 cookie/storage/同源权能），与外层 iframe sandbox 形成双层隔离；
//   仅额外允许下载和由用户触发的新标签页，以支持报告附件与 DOI/PMID 外链
// - 本 capability 目录内的资源、数据请求、媒体与 Worker 默认可用；
// - 外部网络资源与 API 始终禁止，避免上传页面向第三方泄露访问与内容数据；
// - 表单提交、插件对象与 base URL 改写始终禁止。
//   注意一：sandbox 使文档成为 opaque origin，CSP 的 'self' 永不匹配，
//   必须显式 origin。注意二：host source 支持路径前缀（以 / 结尾），
//   收紧到 /report/<cap>/ 而非整个主站 origin——服务端授权与浏览器 CSP
//   限制在同一个 capability namespace，主站其他路径（如 /api/*）
//   即使被写进 <img>/<script> 也会被 CSP 拦截
export function reportDocCsp(capBase: string, frameAncestor: string): string {
  return [
    `sandbox ${REPORT_SANDBOX_TOKENS}`,
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${capBase}/`,
    `style-src 'unsafe-inline' ${capBase}/`,
    `img-src ${capBase}/ data: blob:`,
    `font-src ${capBase}/ data:`,
    `media-src ${capBase}/ data: blob:`,
    // 嵌入式 PDF 预览等场景：允许报告内嵌 <iframe> 指向 capability 目录
    `frame-src ${capBase}/`,
    `connect-src ${capBase}/`,
    `worker-src ${capBase}/ blob:`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${frameAncestor}`,
  ].join("; ");
}

const reportHeaderSpacer =
  '<div data-viewer-header hidden style="position:relative!important;width:100%!important;height:82px!important;min-height:82px!important;max-height:82px!important;flex:0 0 82px!important;margin:0!important;padding:0!important;border:0!important"></div>';

/**
 * 报告入口 HTML 的确定性后处理（平台约定层面）：
 * 1. 剥离模板自带的报告头（标题 + 返回按钮）：页面统一在上方渲染系统头；
 * 2. 注入 PDF/系统头安全桥接、文档流系统头与滚动条隐藏样式。
 */
export function renderReportDoc(
  html: string,
  bridgeToken: string,
  displayMode: DisplayMode = "frame",
): string {
  // 网页发布保留上传文档的全部结构和样式；安全隔离仍由响应 CSP 与 iframe 提供。
  if (displayMode === "bare") return html;
  if (!/^[A-Za-z0-9_-]{43}$/.test(bridgeToken)) {
    throw new Error("report bridge token is invalid");
  }

  // 隐藏 iframe 文档自身及全部子容器滚动条（与平台 design-system.css 口径一致），
  // 保留滚轮/触控滚动能力。
  // - 滚动条隐藏样式必须注入 <head> 首位：Safari 首绘早于文档尾解析，
  //   若放在 </body> 前，首帧会按「有滚动条槽」布局、样式生效后槽释放，
  //   居中内容会向右滑约 7px（打开报告瞬间卡片从左向右移动一下的根因）
  const injectStyle =
    "<style>*{scrollbar-width:none!important;scrollbar-gutter:auto!important}*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}img{-webkit-user-drag:none;user-select:none}[data-viewer-header][hidden],html[data-viewer-presenting] [data-viewer-header]{display:none!important}</style>";
  const { head, body, headers } = locateDocument(html);
  const fragments = [
    html.slice(0, head),
    injectStyle,
    runtimeScript("bootstrap", bridgeToken),
    html.slice(head, body),
    reportHeaderSpacer,
    runtimeScript("mount", bridgeToken),
  ];
  let cursor = body;
  for (const [start, end] of headers) {
    fragments.push(html.slice(cursor, start));
    cursor = end;
  }
  fragments.push(html.slice(cursor));
  return fragments.join("");
}

// 使用源码区间，避免重序列化改变正文、内联脚本和资源地址。省略标签时保留文档类型与头部元数据。
const metadata = new Set(["base", "link", "meta", "title", "style", "script", "noscript", "template"]);
function locateDocument(html: string) {
  let head = 0;
  let body: number | undefined;
  let depth = 0;
  let headerStart: number | undefined;
  let headerDepth = 0;
  const headers: [number, number][] = [];
  const parser = new Parser({
    onprocessinginstruction(name) {
      if (name === "!doctype" && body === undefined) head = parser.endIndex + 1;
    },
    onopentag(name, attrs) {
      if (depth || metadata.has(name)) {
        depth++;
        return;
      }
      if (body === undefined) {
        if (name === "html" || name === "head") {
          head = parser.endIndex + 1;
          return;
        }
        body = name === "body" ? parser.endIndex + 1 : parser.startIndex;
      }
      if (name === "header") {
        if (headerStart !== undefined) headerDepth++;
        else if (attrs.class?.split(/\s+/).includes("rpt-head")) {
          headerStart = parser.startIndex;
          headerDepth = 1;
        }
      }
    },
    ontext(text) {
      if (body === undefined && !depth && text.trim()) body = parser.startIndex;
    },
    onclosetag(name, implied) {
      if (depth) {
        depth--;
        return;
      }
      if (name === "header" && headerStart !== undefined && --headerDepth === 0) {
        // 未闭合的作者标签不能吞掉其后的正文。
        if (!implied) headers.push([headerStart, parser.endIndex + 1]);
        headerStart = undefined;
      }
      if (name === "html" && body === undefined) body = parser.startIndex;
    },
  });
  parser.end(html);
  return { head, body: body ?? html.length, headers };
}
