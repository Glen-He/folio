// 报告文档渲染（登录态查看页与分享页共用）。
//
// 架构：报告文件通过 /report/<cap>/ 虚拟目录原样输出（capability 即访问凭证，
// 见 features/reports/report-capability.ts），浏览器按文档 URL 原生解析一切相对引用；
// 汇报所需第三方脚本（echarts、3Dmol 等）全部自包含在 ./assets/ 目录内，
// 确保分享下载的离线 ZIP 双击 report.html 即可完整运行。平台不改写用户资源路径。
// 本模块的后处理与路径无关：汇报展示剥离模板自带报告头、注入 PDF/系统头桥接与
// 滚动条样式；网页发布保持原文。

import { REPORT_MESSAGE } from "@/features/reports/viewer/report-bridge-protocol";
import { REPORT_HEADER_ROLES } from "@/features/reports/viewer/report-header-theme";
import type { DisplayMode } from "@/features/reports/display-mode";
import { REPORT_SANDBOX_TOKENS } from "@/features/reports/serving/report-security";
import { reportReviewBridgeScript } from "@/features/reports/serving/report-review-bridge-script";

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
export function reportDocCsp(
  capBase: string,
  frameAncestor: string,
): string {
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

// 续读首帧保护：仅当父页显式通过标准 iframe name 声明存在续读进度时，在首帧解析
// 前隐藏子文档正文并设兜底超时；无续读记录的汇报零遮挡直接渲染。外层 iframe 始终
// 保持正常可见，避免跨进程隐藏触发 WebKit 远程图块停绘。
const reportRestoreGateScript =
  '<script>(function(){var own=document.currentScript;if(own)own.remove();if(window.name==="viewer-resume-v1"){window.name="";document.documentElement.setAttribute("data-viewer-restoring","");window.__viewerRestoreTimer=setTimeout(function(){window.__viewerRestoreTimer=0;document.documentElement.removeAttribute("data-viewer-restoring")},4000)}})();</script>';

// 轻量非侵入式 3Dmol 视图登记器：在汇报脚本执行前通过 Proxy 透明拦截
// $3Dmol / 3Dmol 的 createViewer（兼容 Webpack 不可写 getter 导出），将每个
// GLViewer 实例弱引用绑定到宿主 DOM 节点，供审阅桥接读取与还原相机视角，
// 不修改 3Dmol 自身行为，也不影响垃圾回收。
const report3DmolRegistryScript =
  '<script>(function(){var own=document.currentScript;if(own)own.remove();if(typeof WeakMap!=="function"||typeof Proxy!=="function")return;var map=new WeakMap();window.__viewer3DmolRegistry=map;function wrapLib(lib){if(!lib||typeof lib!=="object"||lib.__viewerProxy)return lib;return new Proxy(lib,{get:function(target,prop){if(prop==="__viewerProxy")return true;if(prop==="createViewer"){var orig=target.createViewer;if(typeof orig!=="function")return orig;return function(el){var v=orig.apply(target,arguments);try{var node=typeof el==="string"?document.getElementById(el):el&&el.nodeType===1?el:el&&el[0]&&el[0].nodeType===1?el[0]:null;if(node&&v)map.set(node,v)}catch(e){}return v}}return Reflect.get(target,prop,target)}})}function hookGlobal(name){var ref=window[name]?wrapLib(window[name]):undefined;try{Object.defineProperty(window,name,{configurable:true,get:function(){return ref},set:function(v){ref=wrapLib(v)}})}catch(e){}}hookGlobal("$3Dmol");hookGlobal("3Dmol")})();</script>';

// PDF 桥接：报告始终留在 opaque-origin sandbox 中，只把“用户要预览/下载
// 哪个 PDF”通过 postMessage 告知可信父页。父页会再次校验 URL 必须位于当前
// capability 目录内。这样无需 allow-same-origin，也不依赖各浏览器能否在
// sandbox 内运行内置 PDF 阅读器。
function reportPdfBridgeScript(bridgeToken: string): string {
  return `<script>(function(bridgeToken){var own=document.currentScript;if(own)own.remove();var lastGesture=0;function pdfUrl(value){if(!value)return"";try{var u=new URL(value,document.baseURI);return /\\.pdf$/i.test(u.pathname)?u.href:""}catch(e){return""}}function send(action,url,title){try{if(window.parent!==window)window.parent.postMessage({${JSON.stringify(REPORT_MESSAGE.pdf)}:{action:action,url:url,title:title||"PDF 预览",bridgeToken:bridgeToken}},"*")}catch(e){}}function frameTitle(frame){var fixed=frame.parentElement&&frame.parentElement.querySelector(".pdf-title");return fixed&&fixed.textContent&&fixed.textContent.trim()||frame.getAttribute("title")||document.title||"PDF 预览"}function hideSandboxViewer(frame){var node=frame;while(node&&node!==document.body){try{if(getComputedStyle(node).position==="fixed"){node.style.display="none";return}}catch(e){}node=node.parentElement}frame.style.display="none"}function interceptFrame(frame){if(!(frame instanceof HTMLIFrameElement)||Date.now()-lastGesture>1500)return;var url=pdfUrl(frame.getAttribute("src"));if(!url)return;frame.setAttribute("src","about:blank");hideSandboxViewer(frame);send("preview",url,frameTitle(frame))}document.addEventListener("click",function(event){lastGesture=Date.now();var target=event.target instanceof Element?event.target:null;var link=target&&target.closest("a[href]");if(link&&link.target==="_blank"){link.relList.add("noopener");link.relList.add("noreferrer")}if(!link||!link.hasAttribute("download"))return;var url=pdfUrl(link.getAttribute("href"));if(!url)return;event.preventDefault();send("download",url,link.getAttribute("download")||"")},true);new MutationObserver(function(records){for(var i=0;i<records.length;i++){var target=records[i].target;if(target instanceof HTMLIFrameElement)interceptFrame(target)}}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:["src"]})})(${JSON.stringify(bridgeToken)});</script>`;
}

// 可见系统头进入 iframe 的真实文档流，与正文由浏览器原生同步滚动。真正的
// 分享弹窗与返回路由仍在可信父页：桥接只接受 Shadow DOM 内 isTrusted 点击，
// 并使用服务端派生的私有 bridge token，上传 HTML 无法伪造平台操作消息。
function reportHeaderBridgeScript(bridgeToken: string): string {
  return `<script>(function(bridgeToken){
  var own=document.currentScript;if(own)own.remove();
  var host=document.querySelector("[data-viewer-header]");
  if(!host||!host.attachShadow||window.parent===window)return;
  var post=window.parent.postMessage.bind(window.parent);
  var root=host.attachShadow({mode:"open"});
  var configured=false;
  var style=document.createElement("style");
  style.textContent=":host{display:block;width:100%;height:82px;min-height:82px;max-height:82px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','PingFang SC','Microsoft YaHei',sans-serif}*{box-sizing:border-box}.head{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;max-width:1280px;height:82px;margin:0 auto;padding:32px 0 10px}.title{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--viewer-font-size-page-title,32px);font-weight:var(--viewer-font-weight-bold,700);line-height:var(--viewer-line-height-page-title,40px);letter-spacing:-.02em;color:var(--viewer-text-primary)}.actions{display:flex;flex:0 0 auto;align-items:center;gap:8px;height:36px}.action{display:inline-flex;align-items:center;justify-content:center;gap:var(--viewer-space-1);height:var(--viewer-control-height);padding:0 var(--viewer-space-4);border:0;border-radius:var(--viewer-radius-pill);background:var(--viewer-surface);color:var(--viewer-text-secondary);font:var(--viewer-font-weight-medium) var(--viewer-font-size-body)/var(--viewer-line-height-body) -apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','PingFang SC','Microsoft YaHei',sans-serif;white-space:nowrap;cursor:pointer;-webkit-user-select:none;user-select:none;transition:background-color .15s ease,color .15s ease}.action:hover{background:var(--viewer-control-hover);color:var(--viewer-text-primary)}.action:focus-visible{outline:2px solid var(--viewer-accent);outline-offset:2px}.action svg{width:15px;height:15px}@media(prefers-reduced-motion:reduce){.action{transition:none}}";
  root.appendChild(style);
  function icon(kind){var box=document.createElementNS("http://www.w3.org/2000/svg","svg");box.setAttribute("viewBox","0 0 24 24");box.setAttribute("fill","none");box.setAttribute("stroke","currentColor");box.setAttribute("stroke-width",kind==="back"?"2":"1.8");box.setAttribute("stroke-linecap","round");box.setAttribute("stroke-linejoin","round");box.setAttribute("aria-hidden","true");box.innerHTML=kind==="share"?'<path d="M8.5 9.5H7a2.8 2.8 0 0 0-2.8 2.8v4.9A2.8 2.8 0 0 0 7 20h10a2.8 2.8 0 0 0 2.8-2.8v-4.9A2.8 2.8 0 0 0 17 9.5h-1.5"/><path d="M12 14V4.2"/><path d="M8.6 7.4 11.3 4.7a1 1 0 0 1 1.4 0l2.7 2.7"/>':kind==="download"?'<path d="M4.4 15.2v1.6a2.8 2.8 0 0 0 2.8 2.8h9.6a2.8 2.8 0 0 0 2.8-2.8v-1.6"/><path d="M12 4.6v10.2"/><path d="M8.6 11.6 11.3 14.3a1 1 0 0 0 1.4 0l2.7-2.7"/>':'<path d="M14.1 6.5 9.3 11.3a1 1 0 0 0 0 1.4l4.8 4.8"/>';return box}
  function action(kind,label,tip){var button=document.createElement("button");button.type="button";button.className="action";button.dataset.action=kind;if(tip)button.setAttribute("aria-label",label+"（"+tip+"）");button.appendChild(icon(kind));button.appendChild(document.createTextNode(label));button.addEventListener("click",function(event){if(!event.isTrusted)return;post({${JSON.stringify(REPORT_MESSAGE.headerAction)}:{bridgeToken:bridgeToken,action:kind}},"*")});return button}
  function render(config){if(!config||typeof config!=="object")return;var title=typeof config.title==="string"?config.title.slice(0,160):"";var back=typeof config.backLabel==="string"?config.backLabel.slice(0,24):"";var downloadTitle=typeof config.downloadTitle==="string"?config.downloadTitle.slice(0,160):"";var head=document.createElement("header");head.className="head";var roles=${JSON.stringify(REPORT_HEADER_ROLES)};if(config.theme)Object.keys(roles).forEach(function(name){var value=config.theme[name];if(typeof value==="string"&&CSS.supports(roles[name],value))head.style.setProperty("--viewer-"+name,value)});var heading=document.createElement("h1");heading.className="title";heading.textContent=title;head.appendChild(heading);var actions=document.createElement("div");actions.className="actions";if(config.share===true)actions.appendChild(action("share","分享"));if(config.download===true)actions.appendChild(action("download","下载",downloadTitle));if(back)actions.appendChild(action("back",back));head.appendChild(actions);while(root.childNodes.length>1)root.removeChild(root.lastChild);root.appendChild(head);configured=true}
  window.addEventListener("message",function(event){if(event.source!==window.parent)return;var data=event.data;render(data&&data[${JSON.stringify(REPORT_MESSAGE.headerConfig)}])});
  function ready(){if(!configured)post({${JSON.stringify(REPORT_MESSAGE.headerReady)}:bridgeToken},"*")}
  ready();window.addEventListener("load",ready);setTimeout(ready,250);setTimeout(ready,1000)
})(${JSON.stringify(bridgeToken)});</script>`;
}

const reportHeaderSpacer =
  '<div data-viewer-header style="display:block!important;position:relative!important;width:100%!important;height:82px!important;min-height:82px!important;max-height:82px!important;flex:0 0 82px!important;margin:0!important;padding:0!important;border:0!important"></div>';

/**
 * 报告入口 HTML 的确定性后处理（平台约定层面）：
 * 1. 剥离模板自带的报告头（标题 + 返回按钮）：页面统一在上方渲染系统头；
 * 2. 注入 PDF/系统头安全桥接、文档流系统头与滚动条隐藏样式。
 */
export function renderReportDoc(html: string, bridgeToken: string, displayMode: DisplayMode = "frame"): string {
  // 网页发布保留上传文档的全部结构和样式；安全隔离仍由响应 CSP 与 iframe 提供。
  if (displayMode === "bare") return html;
  if (!/^[A-Za-z0-9_-]{43}$/.test(bridgeToken)) {
    throw new Error("report bridge token is invalid");
  }

  // 剥离模板自带的报告头
  html = html.replace(
    /<header\b[^>]*class="[^"]*\brpt-head\b[^"]*"[^>]*>[\s\S]*?<\/header>/gi,
    "",
  );

  // 隐藏 iframe 文档自身及全部子容器滚动条（与平台 design-system.css 口径一致），
  // 保留滚轮/触控滚动能力。
  // - 滚动条隐藏样式必须注入 <head> 首位：Safari 首绘早于文档尾解析，
  //   若放在 </body> 前，首帧会按「有滚动条槽」布局、样式生效后槽释放，
  //   居中内容会向右滑约 7px（打开报告瞬间卡片从左向右移动一下的根因）
  const injectStyle =
    '<style>*{scrollbar-width:none!important;scrollbar-gutter:auto!important}*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}img{-webkit-user-drag:none;user-select:none}html[data-viewer-restoring] body,html[data-viewer-restoring] body *{visibility:hidden!important}html[data-viewer-presenting] [data-viewer-header]{display:none!important}</style>';
  if (/<head[^>]*>/i.test(html)) {
    // 桥接脚本放在 head 首位，确保报告自己的点击处理器设置 PDF iframe.src
    // 及初始化 3Dmol 视图前观察器已经就绪。
    html = html.replace(
      /<head[^>]*>/i,
      (m) =>
        m +
        injectStyle +
        reportRestoreGateScript +
        report3DmolRegistryScript +
        reportPdfBridgeScript(bridgeToken),
    );
  } else {
    html =
      injectStyle +
      reportRestoreGateScript +
      report3DmolRegistryScript +
      reportPdfBridgeScript(bridgeToken) +
      html;
  }
  if (/<body[^>]*>/i.test(html)) {
    html = html.replace(
      /<body[^>]*>/i,
      (m) =>
        m +
        reportHeaderSpacer +
        reportHeaderBridgeScript(bridgeToken) +
        reportReviewBridgeScript(bridgeToken),
    );
  } else {
    html =
      reportHeaderSpacer +
      reportHeaderBridgeScript(bridgeToken) +
      reportReviewBridgeScript(bridgeToken) +
      html;
  }
  return html;
}
