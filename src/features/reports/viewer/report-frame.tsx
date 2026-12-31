"use client";

import { REPORT_MESSAGE } from "@/features/reports/viewer/report-bridge-protocol";
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { reportLoadCopy } from "./report-load-copy";
import { REPORT_HEADER_ROLES } from "./report-header-theme";
import { Modal } from "@/shared/ui/modal/modal";
import {
  advancePdfLoadState,
  isReportPdfMessage,
  pdfDownloadUrl,
  resolveReportPdfUrl,
  type PdfLoadState,
} from "@/features/reports/viewer/report-pdf";
import {
  REVIEW_THEME_ROLES,
  isReviewIframeMessage,
  type ReviewIframeEvent,
  type ReviewParentCommand,
} from "@/features/reports/viewer/report-review-protocol";
import type { DisplayMode } from "@/features/reports/display-mode";
import { REPORT_SANDBOX_TOKENS } from "@/features/reports/serving/report-security";

export type ReportReviewChannel = {
  send: (cmd: ReviewParentCommand) => void;
};

// 系统头「分享」按钮与父页分享弹窗之间的请求事件名
// （原独立文件 report-header.ts 仅含此常量，按内聚原则并入其主要消费方）
export const REPORT_SHARE_REQUEST_EVENT = "report:share-request:v1";

type PdfPreview = { id: number; url: string; title: string };
type PdfReadyTimer = { previewId: number; timer: number };

/**
 * 报告沙箱 iframe（登录态查看页与分享页共用）。
 *
 * 报告始终在系统头以下的独立视口内滚动。不能把 iframe 撑到正文高度：
 * 那会让报告内的 position:fixed、vh、sticky 与 IntersectionObserver 误把
 * 整篇正文当成浏览器视口，破坏普通 HTML 在本地运行时的布局语义。
 */
function FramedReport({
  src,
  title,
  bridgeToken,
  downloadUrl,
  downloadTitle,
  onReviewEvent,
  reviewChannelRef,
}: {
  src: string;
  title: string;
  bridgeToken: string;
  downloadUrl?: string;
  downloadTitle?: string;
  onReviewEvent?: (event: ReviewIframeEvent) => void;
  reviewChannelRef?: MutableRefObject<ReportReviewChannel | null>;
}) {
  const [documentState, setDocumentState] = useState<
    "loading" | "unconfirmed" | "ready"
  >("loading");
  const [pdfPreview, setPdfPreview] = useState<PdfPreview | null>(null);
  const [pdfLoadState, setPdfLoadState] =
    useState<PdfLoadState>("loading");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pdfPreviewIdRef = useRef(0);
  const pdfReadyTimerRef = useRef<PdfReadyTimer | null>(null);

  const clearPdfReadyTimer = useCallback((previewId?: number) => {
    const pending = pdfReadyTimerRef.current;
    if (!pending || (previewId !== undefined && pending.previewId !== previewId)) {
      return;
    }
    window.clearTimeout(pending.timer);
    pdfReadyTimerRef.current = null;
  }, []);

  const closePdfPreview = useCallback(() => {
    pdfPreviewIdRef.current += 1;
    clearPdfReadyTimer();
    setPdfPreview(null);
  }, [clearPdfReadyTimer]);

  const sendReportHeaderConfig = useCallback((el: HTMLIFrameElement) => {
    const shell = el.closest<HTMLElement>(".report-viewer-shell");
    const header = shell?.querySelector<HTMLElement>(".rpt-sys-head");
    if (!header || !el.contentWindow) return;
    const share = header.querySelector("[data-report-share-trigger]") !== null;
    const back = header.querySelector<HTMLAnchorElement>("a.rpt-sys-back");
    // 沙箱不继承父页样式，系统头仅接收白名单中的颜色和尺寸角色。
    const styles = getComputedStyle(header);
    const theme = Object.fromEntries(
      Object.keys(REPORT_HEADER_ROLES).map((name) => [
        name, styles.getPropertyValue(`--${name}`).trim(),
      ]),
    );
    el.contentWindow.postMessage(
      {
        [REPORT_MESSAGE.headerConfig]: {
          theme,
          title: header.querySelector(".rpt-sys-title")?.textContent?.trim() || title,
          share,
          download: Boolean(downloadUrl),
          downloadTitle: downloadTitle || "",
          backLabel: back?.textContent?.trim() || "",
        },
      },
      "*",
    );
  }, [downloadTitle, downloadUrl, title]);

  // 跨域 iframe 即使收到错误页也可能触发 load。只有当前沙箱的握手能确认加载。
  useEffect(() => {
    if (documentState !== "loading") return;
    const timer = window.setTimeout(() => {
      setDocumentState((state) => state === "loading" ? "unconfirmed" : state);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [documentState]);

  // 向父级审阅工作区暴露安全的下行指令发送器。
  useEffect(() => {
    if (!reviewChannelRef) return;
    const styles = getComputedStyle(document.documentElement);
    const theme = Object.fromEntries(REVIEW_THEME_ROLES.map((key) => [
      key, styles.getPropertyValue("--" + key).trim(),
    ]));
    reviewChannelRef.current = {
      send(cmd: ReviewParentCommand) {
        const win = iframeRef.current?.contentWindow;
        if (!win) return;
        const message = cmd.type === "sync-state" ? { ...cmd, theme } : cmd;
        win.postMessage({ [REPORT_MESSAGE.reviewCommand]: message }, "*");
      },
    };
    return () => {
      reviewChannelRef.current = null;
    };
  }, [reviewChannelRef]);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const el = iframeRef.current;
      // 只信来自自己 iframe 窗口的消息（sandbox 下 origin 为 null，用 source 引用判等）
      if (!el || e.source !== el.contentWindow) return;
      const data = e.data as
        | {
            [REPORT_MESSAGE.pdf]?: unknown;
            [REPORT_MESSAGE.reviewEvent]?: unknown;
            [REPORT_MESSAGE.headerReady]?: unknown;
            [REPORT_MESSAGE.documentReady]?: unknown;
            [REPORT_MESSAGE.headerAction]?: unknown;
          }
        | null;

      if (data?.[REPORT_MESSAGE.documentReady] === bridgeToken) {
        setDocumentState("ready");
      }

      const readyToken = data?.[REPORT_MESSAGE.headerReady];
      if (readyToken === bridgeToken) {
        sendReportHeaderConfig(el);
      }

      const reviewEvent = data?.[REPORT_MESSAGE.reviewEvent];
      if (onReviewEvent && isReviewIframeMessage(reviewEvent, bridgeToken)) {
        onReviewEvent(reviewEvent);
      }

      const headerAction = data?.[REPORT_MESSAGE.headerAction];
      if (
        headerAction &&
        typeof headerAction === "object" &&
        "action" in headerAction &&
        "bridgeToken" in headerAction &&
        headerAction.bridgeToken === bridgeToken
      ) {
        if (headerAction.action === "share") {
          window.dispatchEvent(new Event(REPORT_SHARE_REQUEST_EVENT));
        } else if (headerAction.action === "download" && downloadUrl) {
          const link = document.createElement("a");
          link.href = downloadUrl;
          link.rel = "noopener";
          document.body.appendChild(link);
          link.click();
          link.remove();
        } else if (headerAction.action === "back") {
          el.closest(".report-viewer-shell")
            ?.querySelector<HTMLAnchorElement>("a.rpt-sys-back")
            ?.click();
        }
      }

      const message = data?.[REPORT_MESSAGE.pdf];
      if (!isReportPdfMessage(message, bridgeToken)) return;
      const resource = resolveReportPdfUrl(src, message.url, window.location.href);
      if (!resource) return;

      if (message.action === "preview") {
        clearPdfReadyTimer();
        const id = pdfPreviewIdRef.current + 1;
        pdfPreviewIdRef.current = id;
        setPdfLoadState("loading");
        setPdfPreview({
          id,
          url: resource.href,
          title: message.title?.trim().slice(0, 160) || "PDF 预览",
        });
        return;
      }

      const link = document.createElement("a");
      link.href = pdfDownloadUrl(resource);
      link.download = "";
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    bridgeToken,
    clearPdfReadyTimer,
    downloadUrl,
    onReviewEvent,
    sendReportHeaderConfig,
    src,
  ]);

  // 子页可能在父页接管前已完成加载。先监听回执，再主动补发配置。
  useEffect(() => {
    const el = iframeRef.current;
    if (el) sendReportHeaderConfig(el);
  }, [sendReportHeaderConfig]);

  useEffect(() => {
    if (!pdfPreview) return;
    const previewId = pdfPreview.id;
    const isCurrent = () => pdfPreviewIdRef.current === previewId;
    const slowTimer = window.setTimeout(() => {
      if (!isCurrent()) return;
      setPdfLoadState((state) => advancePdfLoadState(state, "slow"));
    }, 2500);
    // 内置 PDF 阅读器在 Chromium/WebKit 中都不保证触发 iframe load。
    // 最迟四秒后露出阅读器自身界面，避免加载提示永久遮住已可交互的 PDF。
    const revealTimer = window.setTimeout(() => {
      if (!isCurrent()) return;
      setPdfLoadState((state) => advancePdfLoadState(state, "ready"));
    }, 4000);

    return () => {
      window.clearTimeout(slowTimer);
      window.clearTimeout(revealTimer);
      clearPdfReadyTimer(previewId);
    };
  }, [clearPdfReadyTimer, pdfPreview]);

  // sandbox 补充：
  // - allow-downloads：保留报告内非 PDF 附件的原生下载能力；PDF 由父页桥接
  // - allow-popups + escape：放行 target="_blank" 外链（DOI/PMID 等），
  //   新标签页脱离沙箱以正常加载外部站点（不回授报告脚本任何权限）
  // - allow-modals：保留网页对话框语义；表单提交仍被 CSP 禁止
  return (
    <>
      {documentState === "unconfirmed" && (
        <div className="report-load-notice type-body" role="status">
          <span>{reportLoadCopy.unconfirmed}</span>
          <button
            type="button"
            className="btn-light"
            onClick={() => window.location.reload()}
          >
            {reportLoadCopy.reload}
          </button>
        </div>
      )}
      <iframe
        ref={iframeRef}
        src={src}
        data-document-ready={documentState === "ready" || undefined}
        title={title}
        sandbox={REPORT_SANDBOX_TOKENS}
        allow="clipboard-write; fullscreen"
        allowFullScreen
        className="report-frame"
        onLoad={(event) => sendReportHeaderConfig(event.currentTarget)}
        onError={() => setDocumentState("unconfirmed")}
      />
      <Modal
        open={pdfPreview !== null}
        onClose={closePdfPreview}
        title={pdfPreview?.title ?? "PDF 预览"}
        wide
      >
        {pdfPreview && (
          <div className="report-pdf-shell">
            <iframe
              key={pdfPreview.id}
              src={pdfPreview.url}
              title={pdfPreview.title}
              className={`report-pdf-preview${
                pdfLoadState === "ready" ? " report-pdf-preview--ready" : ""
              }`}
              onLoad={() => {
                const previewId = pdfPreview.id;
                clearPdfReadyTimer(previewId);
                const timer = window.setTimeout(() => {
                  if (pdfPreviewIdRef.current !== previewId) return;
                  pdfReadyTimerRef.current = null;
                  setPdfLoadState((state) =>
                    advancePdfLoadState(state, "ready"),
                  );
                }, 800);
                pdfReadyTimerRef.current = { previewId, timer };
              }}
              onError={() => {
                const previewId = pdfPreview.id;
                if (pdfPreviewIdRef.current !== previewId) return;
                clearPdfReadyTimer(previewId);
                setPdfLoadState((state) =>
                  advancePdfLoadState(state, "error"),
                );
              }}
            />
            {pdfLoadState !== "ready" && (
              <div className="report-pdf-loading" role="status" aria-live="polite">
                {pdfLoadState === "error" ? (
                  <>
                    <p>PDF 加载失败</p>
                    <span>请关闭后重试，或返回汇报下载文件查看</span>
                  </>
                ) : (
                  <>
                    <span className="report-pdf-spinner" aria-hidden />
                    <p>
                      {pdfLoadState === "slow"
                        ? "加载时间较长，请稍候…"
                        : "正在加载 PDF…"}
                    </p>
                    <span>首次打开可能需要数秒</span>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

/** 根据展示模式选择网页原生视口或带平台交互桥接的汇报视口。 */
export function ReportFrame(props: {
  src: string;
  title: string;
  bridgeToken: string;
  displayMode: DisplayMode;
  downloadUrl?: string;
  downloadTitle?: string;
  onReviewEvent?: (event: ReviewIframeEvent) => void;
  reviewChannelRef?: MutableRefObject<ReportReviewChannel | null>;
}) {
  if (props.displayMode === "bare") {
    return (
      <iframe
        src={props.src}
        title={props.title}
        sandbox={REPORT_SANDBOX_TOKENS}
        allow="clipboard-write; fullscreen"
        allowFullScreen
        className="report-frame"
      />
    );
  }
  return <FramedReport key={props.src} {...props} />;
}
