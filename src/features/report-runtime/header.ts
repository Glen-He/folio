import { REPORT_MESSAGE } from "@/features/report-protocol/report-bridge-protocol";
import { REPORT_HEADER_ROLES } from "@/features/report-protocol/report-header-theme";
export function header(bridgeToken: string) {
  const own = document.currentScript;
  if (own) own.remove();
  const host = document.querySelector("[data-viewer-header]");
  if (!(host instanceof HTMLElement) || !host.attachShadow || window.parent === window) return;
  const post = window.parent.postMessage.bind(window.parent);
  // 从文档开始解析时就预留顶栏位置，配置到达只填充内容，不再推移正文。
  host.hidden = false;
  const root = host.attachShadow({ mode: "open" });
  let configured = false;
  // 初始文档已解析且顶栏已接管操作，父页才能撤下备用导航。无需等待外部脚本和图片。
  function confirmDocument() {
    if (!configured || document.readyState === "loading") return;
    post({ [REPORT_MESSAGE.documentReady]: bridgeToken }, "*");
  }
  document.addEventListener("readystatechange", confirmDocument);
  const style = document.createElement("style");
  style.textContent =
    ":host{display:block;width:100%;height:82px;min-height:82px;max-height:82px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','PingFang SC','Microsoft YaHei',sans-serif}*{box-sizing:border-box}.head{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;max-width:1280px;height:82px;margin:0 auto;padding:32px 0 10px}.title{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--viewer-font-size-page-title,32px);font-weight:var(--viewer-font-weight-bold,700);line-height:var(--viewer-line-height-page-title,40px);letter-spacing:-.02em;color:var(--viewer-text-primary)}.actions{display:flex;flex:0 0 auto;align-items:center;gap:8px;height:36px}.action{display:inline-flex;align-items:center;justify-content:center;gap:var(--viewer-space-1);height:var(--viewer-control-height);padding:0 var(--viewer-space-4);border:0;border-radius:var(--viewer-radius-pill);background:var(--viewer-surface);color:var(--viewer-text-secondary);font:var(--viewer-font-weight-medium) var(--viewer-font-size-body)/var(--viewer-line-height-body) -apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','PingFang SC','Microsoft YaHei',sans-serif;white-space:nowrap;cursor:pointer;-webkit-user-select:none;user-select:none;transition:background-color .15s ease,color .15s ease}.action:hover{background:var(--viewer-control-hover);color:var(--viewer-text-primary)}.action:focus-visible{outline:2px solid var(--viewer-accent);outline-offset:2px}.action svg{width:15px;height:15px}@media(prefers-reduced-motion:reduce){.action{transition:none}}";
  root.appendChild(style);
  function icon(kind: string) {
    const box = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    box.setAttribute("viewBox", "0 0 24 24");
    box.setAttribute("fill", "none");
    box.setAttribute("stroke", "currentColor");
    box.setAttribute("stroke-width", kind === "back" ? "2" : "1.8");
    box.setAttribute("stroke-linecap", "round");
    box.setAttribute("stroke-linejoin", "round");
    box.setAttribute("aria-hidden", "true");
    box.innerHTML =
      kind === "share"
        ? '<path d="M8.5 9.5H7a2.8 2.8 0 0 0-2.8 2.8v4.9A2.8 2.8 0 0 0 7 20h10a2.8 2.8 0 0 0 2.8-2.8v-4.9A2.8 2.8 0 0 0 17 9.5h-1.5"/><path d="M12 14V4.2"/><path d="M8.6 7.4 11.3 4.7a1 1 0 0 1 1.4 0l2.7 2.7"/>'
        : kind === "download"
          ? '<path d="M4.4 15.2v1.6a2.8 2.8 0 0 0 2.8 2.8h9.6a2.8 2.8 0 0 0 2.8-2.8v-1.6"/><path d="M12 4.6v10.2"/><path d="M8.6 11.6 11.3 14.3a1 1 0 0 0 1.4 0l2.7-2.7"/>'
          : '<path d="M14.1 6.5 9.3 11.3a1 1 0 0 0 0 1.4l4.8 4.8"/>';
    return box;
  }
  function action(kind: "back" | "share" | "download", label: string, tip?: string) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action";
    button.dataset.action = kind;
    if (tip) button.setAttribute("aria-label", label + "（" + tip + "）");
    button.appendChild(icon(kind));
    button.appendChild(document.createTextNode(label));
    button.addEventListener("click", function (event) {
      if (!event.isTrusted) return;
      post({ [REPORT_MESSAGE.headerAction]: { bridgeToken: bridgeToken, action: kind } }, "*");
    });
    return button;
  }
  function render(config: Record<string, unknown>) {
    if (configured || !config || typeof config !== "object") return;
    const title = typeof config.title === "string" ? config.title.slice(0, 160) : "";
    const back = typeof config.backLabel === "string" ? config.backLabel.slice(0, 24) : "";
    const downloadTitle =
      typeof config.downloadTitle === "string" ? config.downloadTitle.slice(0, 160) : "";
    const head = document.createElement("header");
    head.className = "head";
    const roles: Record<string, string> = REPORT_HEADER_ROLES;
    const theme = config.theme;
    if (theme && typeof theme === "object")
      Object.keys(roles).forEach(function (name) {
        const value = Reflect.get(theme, name);
        if (typeof value === "string" && CSS.supports(roles[name], value))
          head.style.setProperty("--viewer-" + name, value);
      });
    const heading = document.createElement("h1");
    heading.className = "title";
    heading.textContent = title;
    head.appendChild(heading);
    const actions = document.createElement("div");
    actions.className = "actions";
    if (config.share === true) actions.appendChild(action("share", "分享"));
    if (config.download === true) actions.appendChild(action("download", "下载", downloadTitle));
    if (back) actions.appendChild(action("back", back));
    head.appendChild(actions);
    root.appendChild(head);
    configured = true;
    confirmDocument();
  }
  window.addEventListener("message", function (event: MessageEvent<Record<string, unknown>>) {
    if (!event.isTrusted || event.source !== window.parent) return;
    const data = event.data;
    if (data && data[REPORT_MESSAGE.headerProbe]) {
      ready();
      return;
    }
    const config = data?.[REPORT_MESSAGE.headerConfig];
    if (config && typeof config === "object") render(config as Record<string, unknown>);
  });
  function ready() {
    if (!configured) post({ [REPORT_MESSAGE.headerReady]: bridgeToken }, "*");
  }
  ready();
}
