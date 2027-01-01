import { expect, type Locator, type Page, type Route } from "@playwright/test";

// 只暂停脚本，保留真实服务端文档、样式和字体加载。
export async function beforeHydration(page: Page, path: string, inspect: () => Promise<void>) {
  const gate = Promise.withResolvers<void>();
  const hold = async (route: Route) => {
    if (route.request().resourceType() === "script") await gate.promise;
    await route.continue();
  };
  await page.route("**/_next/static/**", hold);
  try {
    await page.goto(path, { waitUntil: "commit" });
    await inspect();
  } finally {
    gate.resolve();
  }
  await page.waitForLoadState("load");
  await page.unroute("**/_next/static/**", hold);
}

// 记录每个绘制帧及两个边界，目标被卸载、隐藏或短暂移位也算失败。
export async function trackBounds(target: Locator) {
  const tracker = await target.evaluateHandle((node) => {
    let frame: number;
    const changes = new Set<string>();
    function measure() {
      const { x, y, width, height } = node.getBoundingClientRect();
      changes.add(node.isConnected && width && height && getComputedStyle(node).visibility === "visible"
        ? JSON.stringify({ x, y, width, height }) : "hidden");
    }
    function sample() {
      measure();
      frame = requestAnimationFrame(sample);
    }
    sample();
    return () => {
      cancelAnimationFrame(frame);
      measure();
      return [...changes];
    };
  });
  return async () => {
    const boxes = await tracker.evaluate((stop) => stop());
    await tracker.dispose();
    expect(boxes).not.toContain("hidden");
    expect(boxes).toHaveLength(1);
  };
}

export async function checkFirstLayout(page: Page, path: string, selector: string) {
  const anchor = page.locator(selector).first();
  let finish: () => Promise<void>;
  await beforeHydration(page, path, async () => {
    await expect(anchor).toBeVisible();
    finish = await trackBounds(anchor);
  });
  await expect(anchor).toBeVisible();
  if (selector === ".report-frame") {
    await expect(anchor).toHaveAttribute("data-document-ready", "true");
  } else if (selector === ".auth-submit") {
    await expect(page.getByTestId("auth-form")).toHaveAttribute("data-hydrated", "true");
  } else if (await anchor.evaluate((node) => node instanceof HTMLInputElement)) {
    await expect(anchor).toBeEditable();
  }
  // 覆盖加载事件后的相邻绘制帧，异步业务完成由各场景的回执另行断言。
  await page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  await finish!();
}
