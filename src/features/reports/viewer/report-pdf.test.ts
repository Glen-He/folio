import { describe, expect, it } from "vitest";
import {
  isReportPdfMessage,
  pdfDownloadUrl,
  resolveReportPdfUrl,
} from "@/features/reports/viewer/report-pdf";

describe("报告 PDF 父页桥接", () => {
  const pageHref = "https://app.example/view/demo";
  const reportSrc = "/report/CAP123/report.html";
  const bridgeToken = "trusted-bridge-token";

  it("只接受当前 capability 目录内的 PDF", () => {
    expect(
      resolveReportPdfUrl(
        reportSrc,
        "https://app.example/report/CAP123/papers/a.pdf#page=2",
        pageHref,
      )?.href,
    ).toBe("https://app.example/report/CAP123/papers/a.pdf");
    expect(
      resolveReportPdfUrl(reportSrc, "./papers/A.PDF", pageHref)?.href,
    ).toBe("https://app.example/report/CAP123/papers/A.PDF");
  });

  it("拒绝跨源、越出 capability 与非 PDF 目标", () => {
    expect(
      resolveReportPdfUrl(reportSrc, "https://evil.example/a.pdf", pageHref),
    ).toBeNull();
    expect(
      resolveReportPdfUrl(reportSrc, "/report/OTHER/a.pdf", pageHref),
    ).toBeNull();
    expect(
      resolveReportPdfUrl(reportSrc, "/api/private.pdf", pageHref),
    ).toBeNull();
    expect(
      resolveReportPdfUrl(reportSrc, "./papers/a.html", pageHref),
    ).toBeNull();
  });

  it("识别严格的预览/下载消息", () => {
    expect(
      isReportPdfMessage(
        { action: "preview", url: "./papers/a.pdf", bridgeToken },
        bridgeToken,
      ),
    ).toBe(true);
    expect(
      isReportPdfMessage({
        action: "download",
        url: "./papers/a.pdf",
        title: "a.pdf",
        bridgeToken,
      }, bridgeToken),
    ).toBe(true);
    expect(
      isReportPdfMessage(
        { action: "preview", url: "./papers/a.pdf", bridgeToken: "forged" },
        bridgeToken,
      ),
    ).toBe(false);
    expect(
      isReportPdfMessage({ action: "open", url: "./a.pdf" }, bridgeToken),
    ).toBe(false);
    expect(
      isReportPdfMessage({ action: "preview", url: 1 }, bridgeToken),
    ).toBe(false);
  });

  it("下载 URL 保留既有查询参数并添加显式 disposition 标记", () => {
    const url = new URL(
      "https://app.example/report/CAP123/papers/a.pdf?page=2#section",
    );
    expect(pdfDownloadUrl(url)).toBe(
      "https://app.example/report/CAP123/papers/a.pdf?page=2&__pdf_download_v1=1#section",
    );
    expect(url.searchParams.has("__pdf_download_v1")).toBe(false);
  });
});
