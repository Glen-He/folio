import { REPORT_MESSAGE } from "@/features/report-protocol/report-bridge-protocol";
export function pdf(bridgeToken: string) {
  const own = document.currentScript;
  if (own) own.remove();
  let lastGesture = 0;
  function pdfUrl(value: string | null) {
    if (!value) return "";
    try {
      const u = new URL(value, document.baseURI);
      return /\.pdf$/i.test(u.pathname) ? u.href : "";
    } catch {
      return "";
    }
  }
  function send(action: "preview" | "download", url: string, title: string) {
    try {
      if (window.parent !== window)
        window.parent.postMessage(
          {
            [REPORT_MESSAGE.pdf]: {
              action: action,
              url: url,
              title: title || "PDF 预览",
              bridgeToken: bridgeToken,
            },
          },
          "*",
        );
    } catch {}
  }
  function frameTitle(frame: HTMLIFrameElement) {
    const fixed = frame.parentElement && frame.parentElement.querySelector(".pdf-title");
    return (
      (fixed && fixed.textContent && fixed.textContent.trim()) ||
      frame.getAttribute("title") ||
      document.title ||
      "PDF 预览"
    );
  }
  function hideSandboxViewer(frame: HTMLIFrameElement) {
    let node: HTMLElement | null = frame;
    while (node && node !== document.body) {
      try {
        if (getComputedStyle(node).position === "fixed") {
          node.style.display = "none";
          return;
        }
      } catch {}
      node = node.parentElement;
    }
    frame.style.display = "none";
  }
  function interceptFrame(frame: HTMLIFrameElement) {
    if (!(frame instanceof HTMLIFrameElement) || Date.now() - lastGesture > 1500) return;
    const url = pdfUrl(frame.getAttribute("src"));
    if (!url) return;
    frame.setAttribute("src", "about:blank");
    hideSandboxViewer(frame);
    send("preview", url, frameTitle(frame));
  }
  document.addEventListener(
    "click",
    function (event) {
      lastGesture = Date.now();
      const target = event.target instanceof Element ? event.target : null;
      const link = target && target.closest("a[href]");
      if (link instanceof HTMLAnchorElement && link.target === "_blank") {
        link.relList.add("noopener");
        link.relList.add("noreferrer");
      }
      if (!link || !link.hasAttribute("download")) return;
      const url = pdfUrl(link.getAttribute("href"));
      if (!url) return;
      event.preventDefault();
      send("download", url, link.getAttribute("download") || "");
    },
    true,
  );
  new MutationObserver(function (records) {
    for (let i = 0; i < records.length; i++) {
      const target = records[i].target;
      if (target instanceof HTMLIFrameElement) interceptFrame(target);
    }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["src"] });
}
