import type { ReviewIframeEvent } from "@/features/report-protocol/review-event";


/** 只向外层发送问题类别和章节，不传资源地址、正文或错误堆栈。 */
export function createPreflight(
  isOwnNode: (node: Element) => boolean,
  sectionOf: (node: Element) => number,
  emit: (payload: ReviewIframeEvent) => void,
) {
  const issueNodes = new Map<string, Element>(),
    preflightErrors = new Set<string>();
  let preflightRunning = false;
  window.addEventListener(
    "error",
    function (event: Event) {
      if (event instanceof ErrorEvent) preflightErrors.add("script");
      else if (
        event.target instanceof Element &&
        event.target.matches("link[rel=stylesheet],script[src]")
      )
        preflightErrors.add("resource");
    },
    true,
  );
  window.addEventListener("unhandledrejection", function () {
    preflightErrors.add("script");
  });
  async function runPreflight() {
    if (preflightRunning) return;
    preflightRunning = true;
    const issues = new Set<string>();
    issueNodes.clear();
    function issue(kind: string, node?: Element) {
      const section = node ? sectionOf(node) : -1;
      if (!node || section < 0) {
        issues.add(kind);
        return;
      }
      const key = kind + ":" + section + ":" + issueNodes.size;
      issues.add(key);
      issueNodes.set(key, node);
    }
    const controller = new AbortController();
    const deadline = setTimeout(function () {
      controller.abort();
    }, 9000);
    try {
      const origins = new Map<string, Element>(),
        assets = new Set<string>(),
        root = new URL("./", location.href);
      const scripts = Array.from(document.scripts).filter(function (el) {
        return el.src;
      });
      const images = Array.from(document.images).filter(function (img) {
        return !isOwnNode(img) && (img.currentSrc || img.getAttribute("src") || img.srcset);
      });
      const jobs = images.map(function (img) {
        return async function () {
          // 独立解码延迟图，避免滚动、展开条目或改写图片的加载策略。
          const probe = new Image();
          probe.src = img.currentSrc || img.src;
          const cancel = function () {
            probe.removeAttribute("src");
          };
          controller.signal.addEventListener("abort", cancel, { once: true });
          try {
            await probe.decode();
          } catch {
            if (!controller.signal.aborted) issue("image", img);
          } finally {
            controller.signal.removeEventListener("abort", cancel);
          }
        };
      });
      function include(raw: string | null, node?: Element) {
        if (!raw || raw.startsWith("#")) return;
        const url = URL.parse(raw, document.baseURI);
        if (!url) {
          issue("resource", node);
          return;
        }
        if (url.origin === root.origin && url.pathname.startsWith(root.pathname)) {
          assets.add(url.href);
          if (node) origins.set(url.href, node);
        }
      }
      document
        .querySelectorAll<HTMLElement>(
          'script[src],link[rel="stylesheet"][href],a[download][href],template[data-source-pdf]',
        )
        .forEach(function (el) {
          if (!isOwnNode(el))
            include(
              el.dataset.downloadSource ||
                el.dataset.sourcePdf ||
                el.getAttribute("src") ||
                el.getAttribute("href"),
              el,
            );
        });
      // 只探测作者声明的延迟依赖，不执行脚本或模拟点击下载。
      document.querySelectorAll<HTMLMetaElement>('meta[name="report-assets"]').forEach(function (meta) {
        meta.content.split(/\s+/).forEach((path) => include(path));
      });
      assets.forEach(function (url) {
        jobs.push(async function () {
          try {
            const response = await fetch(url, {
              method: "HEAD",
              credentials: "omit",
              redirect: "error",
              signal: controller.signal,
            });
            if (!response.ok) issue("resource", origins.get(url));
          } catch {
            issues.add(controller.signal.aborted ? "timeout" : "resource");
          }
        });
      });
      document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach(function (a) {
        if (isOwnNode(a) || !a.hash) return;
        let id = a.hash.slice(1);
        try {
          id = decodeURIComponent(id);
        } catch {}
        if (!document.getElementById(id) && !document.getElementsByName(id).length) issue("link", a);
      });
      document.querySelectorAll<HTMLButtonElement>("button[data-source-key]").forEach(function (b) {
        const t = document.getElementById(b.dataset.sourceKey ?? "");
        if (
          !(t instanceof HTMLTemplateElement) ||
          !t.matches("template[data-report-source]") ||
          !t.content.querySelector("h3")
        )
          issue("source", b);
      });
      if (document.querySelector("template[data-report-source]") && !window.reportUI)
        issues.add("source");
      if (
        scripts.some(function (s) {
          return /\/echarts[^/]*\.js/i.test(s.src);
        }) &&
        !window.echarts
      )
        issues.add("chart");
      document.querySelectorAll("[_echarts_instance_]").forEach(function (el) {
        const chart = window.echarts?.getInstanceByDom?.(el);
        if (
          !chart ||
          chart.isDisposed() ||
          (el.getClientRects().length && (!chart.getWidth() || !chart.getHeight()))
        )
          issue("chart", el);
      });
      const loadedLibrary = scripts.some(function (s) {
        return /\/3dmol[^/]*\.js/i.test(s.src);
      });
      if (
        loadedLibrary ||
        Array.from(assets).some(function (url) {
          return /\/3dmol[^/]*\.js/i.test(url);
        }) ||
        document.querySelector(".camera-tools,.view-tools [data-kind=camera]")
      ) {
        const gl = document.createElement("canvas").getContext("webgl");
        if (!gl || (loadedLibrary && !window.$3Dmol?.createViewer)) issues.add("webgl");
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      }
      let cursor = 0;
      await Promise.race([
        Promise.all(
          Array.from({ length: 4 }, async function () {
            while (cursor < jobs.length && !controller.signal.aborted) await jobs[cursor++]();
          }),
        ),
        new Promise<void>(function (resolve) {
          controller.signal.addEventListener(
            "abort",
            function () {
              issues.add("timeout");
              resolve();
            },
            { once: true },
          );
        }),
      ]);
    } catch {
      controller.abort();
      issues.add("timeout");
    } finally {
      clearTimeout(deadline);
      preflightRunning = false;
      preflightErrors.forEach(function (code) {
        issues.add(code);
      });
      emit({ type: "preflight-result", issues: Array.from(issues).slice(0, 60) });
    }
  }

  return { issueNodes, runPreflight };
}
