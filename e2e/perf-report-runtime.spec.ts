import { rm } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { auth } from "@/features/auth/auth";
import { db } from "@/infrastructure/database/client";
import { reportArtifactDir, userReportsDir } from "@/features/reports/storage/report-storage";
import {
  encryptShareToken,
  shareTokenHash,
} from "@/features/sharing/share-credentials";
import { generateShareToken } from "@/features/sharing/report-share";
import {
  copyReportFixture,
  REPORT_RUNTIME_FIXTURES,
} from "./support/report-fixtures";

// 使用仓库的两份自包含演示模板，在同一会话测量首次打开、切换和返回。
// 浏览器可能屏蔽沙箱文档的资源大小，未知值不能作为缓存命中或零开销的证据。
test.skip(process.env.PERF_RUN !== "1", "性能测量专用：PERF_RUN=1 触发");

type PerfFixture = {
  slug: string;
  storageKey: string;
  token: string;
  revisionId: string;
  title: string;
};

const fixture = {
  userId: "",
  reportA: {
    slug: `perf_${randomUUID().slice(0, 8)}`,
    storageKey: `a_${randomUUID().replaceAll("-", "")}`,
    token: generateShareToken(),
    revisionId: randomUUID(),
    title: "平台资源夹具 A",
  } satisfies PerfFixture,
  reportB: {
    slug: `perf_${randomUUID().slice(0, 8)}`,
    storageKey: `a_${randomUUID().replaceAll("-", "")}`,
    token: generateShareToken(),
    revisionId: randomUUID(),
    title: "平台资源夹具 B",
  } satisfies PerfFixture,
};

async function installReport(
  report: PerfFixture,
  sourceDir: string,
): Promise<void> {
  const targetDir = reportArtifactDir(fixture.userId, report.storageKey);
  const sizeBytes = await copyReportFixture(sourceDir, targetDir);

  const reportId = randomUUID();
  await db.query(
    `INSERT INTO reports
       (id, user_id, slug, revision_id, title, date, tag, description, keywords,
        size_bytes, storage_key, template_key)
     VALUES ($1, $2, $3, $4, $5, '2026-09-02', '', '', '', $6, $7, NULL)`,
    [
      reportId,
      fixture.userId,
      report.slug,
      report.revisionId,
      report.title,
      sizeBytes,
      report.storageKey,
    ],
  );
  await db.query(
    `INSERT INTO report_shares (id, report_id, token_hash, token_enc)
     VALUES ($1, $2, $3, $4)`,
    [
      randomUUID(),
      reportId,
      shareTokenHash(report.token),
      encryptShareToken(report.token),
    ],
  );
}

test.beforeAll(async () => {
  const context = await auth.$context;
  const user = await context.internalAdapter.createUser(
    {
      name: "E2E Perf Baseline",
      email: `perf-${randomUUID()}@example.test`,
      emailVerified: true,
    },
    { method: "test" },
  );
  fixture.userId = user.id;

  await installReport(fixture.reportA, REPORT_RUNTIME_FIXTURES.reportA);
  await installReport(fixture.reportB, REPORT_RUNTIME_FIXTURES.reportB);
});

test.afterAll(async () => {
  if (!fixture.userId) return;
  try {
    await db.query('DELETE FROM "user" WHERE id = $1', [fixture.userId]);
  } finally {
    await rm(userReportsDir(fixture.userId), { recursive: true, force: true });
  }
});

async function measure(page: Page, report: PerfFixture) {
  await page.goto("/share/" + report.token);
  const frame = page.getByTitle(report.title, { exact: true }).contentFrame();
  // 只检查模板本身的图表，排除审阅与演讲工具的画布。
  const charts = frame.locator(".chart-box[_echarts_instance_] canvas");
  await expect(charts).toHaveCount(2);
  for (const chart of await charts.all()) await expect(chart).toBeVisible();

  const metrics = await frame.locator("body").evaluate(async () => {
    await document.fonts.ready;
    // 在图表具备布局且完成一次绘制后采样。LCP 仅代表这一时点。
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    function buffered(type: string) {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) return null;
      const observer = new PerformanceObserver(() => {});
      observer.observe({ type, buffered: true });
      const entries = observer.takeRecords();
      observer.disconnect();
      return entries;
    }
    const lcp = buffered("largest-contentful-paint")?.at(-1);
    const tasks = buffered("longtask");
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const fcp = performance.getEntriesByName("first-contentful-paint", "paint")[0];
    const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
      .filter((resource) => resource.initiatorType === "script")
      .map((resource) => ({
        file: new URL(resource.name).pathname.split("/").at(-1),
        transfer: resource.decodedBodySize ? resource.transferSize : null,
        encoded: resource.encodedBodySize || null,
        decoded: resource.decodedBodySize || null,
        start: Math.round(resource.startTime),
        dur: Math.round(resource.duration),
      }));
    return {
      ttfb: nav?.responseStart ? Math.round(nav.responseStart - nav.requestStart) : null,
      fcp: fcp ? Math.round(fcp.startTime) : null,
      lcp: lcp ? Math.round(lcp.startTime) : null,
      dcl: nav?.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : null,
      load: nav?.loadEventEnd ? Math.round(nav.loadEventEnd) : null,
      longTaskCount: tasks?.length ?? null,
      longTaskTotal: tasks ? Math.round(tasks.reduce((sum, t) => sum + t.duration, 0)) : null,
      scripts,
    };
  });
  expect(metrics.scripts.map(({ file }) => file)).toEqual(
    expect.arrayContaining(["echarts.min.js", "report-ui.js"]),
  );
  return metrics;
}

test("报告运行时性能测量覆盖两份模板的首次打开、切换与返回", async ({ page }) => {
  const first = await measure(page, fixture.reportA);
  const second = await measure(page, fixture.reportB);
  const revisit = await measure(page, fixture.reportA);
  console.log(JSON.stringify({ first, second, revisit }, null, 2));
});
