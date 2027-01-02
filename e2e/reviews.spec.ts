import { beforeHydration, checkFirstLayout, trackBounds } from "./support/layout";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { REPORT_MESSAGE } from "@/features/report-protocol/report-bridge-protocol";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import {
  createShareBoard,
  setBoardMembership,
} from "@/features/sharing/share-board";
import { findPublicShareBoard } from "@/features/sharing/public-share-board";
import { createReportShare } from "@/features/sharing/report-share";
import { auth } from "@/features/auth/auth";
import { db } from "@/infrastructure/database/client";
import { userReportsDir } from "@/features/reports/storage/report-storage";

const email = `reviews-${randomUUID()}@example.test`;
const password = "Review-test-password-2026!";
let userId: string;

test.beforeAll(async () => {
  const context = await auth.$context;
  userId = (
    await context.internalAdapter.createUser(
      { name: "审阅测试", email, emailVerified: true },
      { method: "test" },
    )
  ).id;
  await db.query(
    'INSERT INTO account (id, "accountId", "providerId", "userId", password, "updatedAt") VALUES ($1, $2, \'credential\', $2, $3, NOW())',
    [randomUUID(), userId, await context.password.hash(password)],
  );
});

test.afterAll(async () => {
  if (!userId) return;
  await db.query('DELETE FROM "user" WHERE id = $1', [userId]);
  await fs.rm(userReportsDir(userId), { recursive: true, force: true });
});

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("邮箱", { exact: true }).fill(email);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page
    .getByTestId("auth-form")
    .getByRole("button", { name: "登录", exact: true })
    .click();
  await expect(page).toHaveURL(/\/home$/);
});

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).first();
}

async function expectOptionRows(options: Locator, height: 28 | 32) {
  await expect(options.first()).toBeVisible();
  const rows = await options.evaluateAll((nodes) =>
    nodes.slice(0, 2).map((el) => {
      const rect = el.getBoundingClientRect();
      return { height: rect.height, bottom: rect.bottom, top: rect.top };
    }),
  );
  expect(rows.map((row) => row.height)).toEqual([height, height]);
  expect(rows[1].top - rows[0].bottom).toBeCloseTo(2);
}

async function uploadReviewReport(
  page: Page,
  displayMode: "frame" | "bare",
  content = "",
) {
  const html = `<!doctype html><html><head></head><body style="margin:0"><main class="page" style="width:1280px;margin:auto"><section class="card"><h2>测试章节</h2>${content}</section></main></body></html>`;
  const upload = await page.request.post("/api/reports", {
    headers: { ...{ Origin: new URL(page.url()).origin }, "Idempotency-Key": crypto.randomUUID() },
    multipart: {
      title: "审阅验收",
      date: "2026-12-25",
      displayMode,
      file: {
        name: "report.html",
        mimeType: "text/html",
        buffer: Buffer.from(html),
      },
    },
  });
  expect(upload.status()).toBe(200);
  const { slug } = await upload.json();
  return slug as string;
}

async function startReview(page: Page, displayMode: "frame" | "bare", content = "") {
  const slug = await uploadReviewReport(page, displayMode, content);
  await page.goto(`/view/${slug}?reviews=1`);
  if (displayMode === "frame") {
    await expect(button(page, "阅读目录")).toBeVisible();
  }
  await button(page, "新建审阅").click();
  await page.locator("#review-create-title").fill("第一轮");
  await button(page, "开始审阅").click();
  return slug;
}

test("审阅列表保留阅读工具，长名称独占标题行，切换视图不重复入口", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1710, height: 900 });
  await startReview(page, "frame");
  await button(page, "返回审阅列表").click();
  const dock = page.locator(".reading-dock");
  await expect(dock).toBeVisible();
  await button(page, "阅读目录").click();
  await expect(page.locator(".reading-list button").first()).toContainText(
    "测试章节",
  );
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 800 });
  await button(page, "阅读目录").click();
  await page.locator(".reading-list button").first().click();
  await expect(page.locator(".reading-pop")).toBeHidden();
  await page.setViewportSize({ width: 1710, height: 900 });
  await button(page, "新建审阅").click();
  const title =
    "新建审阅记录用于检查长名称在不同宽度下是否与右侧的操作发生冲突";
  await page.locator("#review-create-title").fill(title);
  await button(page, "开始审阅").click();
  await expect(dock).toBeHidden();
  const heading = page.getByRole("heading", { name: title });
  await expect(heading).toHaveAttribute("title", title);
  for (const width of [1280, 1440, 1512, 1680, 1696, 1728, 1920, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const scope = width >= 900 ? ".review-toolbar" : ".review-drawer-head";
    await expect(
      page.locator(scope).getByRole("button", { name: "审阅目录" }),
    ).toBeInViewport();
    await expect(page.getByRole("button", { name: "审阅目录" })).toHaveCount(1);
    const titleRect = (await heading.boundingBox())!;
    expect(titleRect.x + titleRect.width).toBeLessThan(
      (await button(page, "关闭审阅面板").boundingBox())!.x,
    );
    const left = (await button(page, "返回审阅列表").boundingBox())!;
    const right = (await button(page, "关闭审阅面板").boundingBox())!;
    expect(left.y).toBe(right.y);
    expect(left.height).toBe(right.height);
    await page.mouse.move(0, 0);
    const nav = page.locator(".review-drawer-head .btn-panel-nav");
    const backgrounds = await nav.evaluateAll((nodes) =>
      nodes.map((el) => getComputedStyle(el).backgroundColor),
    );
    expect(backgrounds).toHaveLength(2);
    expect(backgrounds[0]).toBe(backgrounds[1]);
    expect(backgrounds[0]).not.toBe("rgba(0, 0, 0, 0)");
  }
});

test("审阅标题、筛选与卡片按背景外沿对齐，锁定后目录移入标题行", async ({
  page,
}) => {
  await startReview(page, "frame");
  for (const text of ["甲", "乙"]) {
    await button(page, "章节 / 整篇").click();
    await page.getByPlaceholder("输入批注…").fill(text);
    await button(page, "保存").click();
    await expect(
      page.locator(".review-item-card").getByText(text, { exact: true }),
    ).toBeVisible();
  }
  const back = button(page, "返回审阅列表");
  const close = button(page, "关闭审阅面板");
  const filter = button(page, "筛选与排序");
  const next = button(page, "下一条批注");
  for (const width of [1280, 1440, 1512, 1680, 1696, 1728, 1920, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await filter.hover();
    const card = (await page
      .locator(".review-item-card")
      .first()
      .boundingBox())!;
    for (const target of [back, filter]) {
      expect((await target.boundingBox())!.x).toBe(card.x);
    }
    for (const target of [close, next]) {
      const box = (await target.boundingBox())!;
      expect(box.x + box.width).toBe(card.x + card.width);
    }
  }
  await page.setViewportSize({ width: 1710, height: 850 });
  await button(page, "更多审阅操作").click();
  await page.getByRole("menuitem", { name: "审阅设置" }).click();
  await page.getByRole("switch", { name: "归档锁定" }).click();
  await button(page, "保存").click();
  await expect(page.locator(".review-toolbar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "审阅目录" })).toHaveCount(1);
  await page
    .locator(".review-drawer-head")
    .getByRole("button", { name: "审阅目录" })
    .click();
  await expect(page.getByRole("menuitem", { name: /测试章节/ })).toBeVisible();
});

test("审阅结论横排选项使用常规高度与统一间隔", async ({ page }) => {
  await startReview(page, "frame");
  await button(page, "章节 / 整篇").click();
  await page.getByPlaceholder("输入批注…").fill("检查结论选项");
  await button(page, "保存").click();
  await button(page, "填写结论").click();
  const choices = page.getByRole("group", { name: "选择审阅结论" });
  await expect(choices).toHaveCSS("gap", "2px");
  const first = choices.getByRole("button").first();
  await expect(first).toHaveCSS("height", "32px");
  await first.press("ArrowRight");
  const second = choices.getByRole("button").nth(1);
  await expect(second).toBeFocused();
  await page.keyboard.press("Space");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(second).toHaveAttribute("aria-pressed", "false");
});

test("宽屏整体居中，悬浮时保留正文尺寸，收折后工具栏归中", async ({ page }) => {
  await startReview(page, "frame");
  const card = page.frameLocator(".report-frame").locator(".card");
  const drawer = page.locator(".review-drawer");
  const menu = button(page, "审阅目录");
  await expect(
    page.locator(".review-toolbar").getByRole("button", { name: "审阅目录" }),
  ).toHaveText("01 / 01");
  await expect(page.locator(".reading-pill")).toHaveCount(0);
  for (const width of [1696, 1710, 1712, 1728, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(async () => {
        const a = (await card.boundingBox())!;
        const b = (await page.locator(".review-drawer").boundingBox())!;
        return [b.x - a.x - a.width, width - b.x - b.width - a.x];
      })
      .toEqual([24, 0]);
    await expect(drawer).toHaveCSS("box-shadow", "none");
    await expect(page.locator(".review-drawer-rail")).toHaveCSS(
      "position",
      "relative",
    );
  }
  await menu.click();
  await expect(page.getByRole("menuitem", { name: /测试章节/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  for (const width of [1280, 1440, 1512, 1680, 1695]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(drawer).not.toHaveCSS("box-shadow", "none");
    expect((await card.boundingBox())!.width).toBe(1280);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".review-drawer-rail")).toHaveCSS("position", "absolute");
  expect((await card.boundingBox())!.width).toBe(1280);
  await button(page, "收折审阅面板").click();
  await expect(page.locator(".reading-pill")).toHaveCount(0);
  const toolbar = (await page.locator(".review-toolbar").boundingBox())!;
  expect(toolbar.x + toolbar.width / 2).toBe(720);
  await expect(
    page.locator(".review-toolbar").getByRole("button", { name: "审阅目录" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await button(page, "选择标注颜色").click();
  const palette = page.getByRole("menu", { name: "标注颜色" });
  const swatches = palette.getByRole("menuitemradio");
  await expect(swatches).toHaveCount(7);
  await expect(palette).toHaveCSS("gap", "2px");
  await expect(palette).toBeInViewport({ ratio: 1 });
  await expect(swatches.first()).toBeFocused();
  await expect(swatches.first().locator("span")).toHaveCSS(
    "background-color",
    "rgb(255, 59, 48)",
  );
  await page.keyboard.press("ArrowLeft");
  await expect(swatches.last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(button(page, "选择标注颜色")).toBeFocused();
  await button(page, "章节 / 整篇").click();
  await expect(page.getByPlaceholder("输入批注…")).toBeVisible();
});

test("网页连续批注、回复和编辑保护、返回列表撤销、旧页面拒绝写入", async ({
  page,
}) => {
  await page.clock.install();
  const slug = await startReview(page, "bare");
  const body = page.getByPlaceholder("输入批注…");
  for (const text of ["第一条", "第二条"]) {
    if (text === "第二条") await button(page, "添加整篇批注").click();
    await body.fill(text);
    await button(page, "保存").click();
    await expect(
      page.locator(".review-item-card").getByText(text, { exact: true }),
    ).toBeVisible();
  }
  await page.reload();
  await button(page, "回复").click();
  const reply = page.getByPlaceholder("输入回复…");
  await expect(reply).toBeFocused();
  await reply.fill("   ");
  await button(page, "回复中").click();
  await expect(reply).toHaveCount(0);
  await button(page, "回复").click();
  await reply.fill("待确认");
  await button(page, "回复中").click();
  await expect(reply).toBeFocused();
  await expect(reply).toHaveValue("待确认");
  await button(page, "返回审阅列表").click();
  await button(page, "继续编辑").click();
  await expect(reply).toHaveValue("待确认");
  await button(page, "取消").click();
  const menu = button(page, "批注 #1 更多操作");
  await menu.click();
  await page.getByText("编辑批注", { exact: true }).click();
  const edit = page.locator(".review-item-card textarea");
  await edit.fill("正在修改");
  await button(page, "关闭审阅面板").click();
  await button(page, "继续编辑").click();
  await expect(edit).toHaveValue("正在修改");
  await button(page, "取消").click();
  await menu.click();
  await page.getByText("删除批注", { exact: true }).click();
  await button(page, "返回审阅列表").click();
  await page.getByRole("button", { name: /全部待处理/ }).click();
  const pending = page.locator(".review-item-card");
  await expect(pending).toHaveCount(1);
  await expect(pending).toContainText("第二条");
  const undo = button(page, "撤销");
  await undo.hover();
  await page.clock.fastForward(5300);
  await undo.focus();
  await page.mouse.move(15, 350);
  await page.clock.fastForward(5300);
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(pending).toHaveCount(2);
  await expect(pending.filter({ hasText: "第一条" })).toBeVisible();
  await button(page, "返回审阅列表").click();
  await button(page, "进入「第一轮」").click();
  await expect(page.getByText("第一条", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("第一条", { exact: true })).toBeVisible();

  const replace = await page.request.patch(`/api/reports/${slug}`, {
    headers: { ...{ Origin: new URL(page.url()).origin }, "Idempotency-Key": crypto.randomUUID(), "If-Match": '"1"' },
    multipart: {
      title: "审阅验收",
      date: "2026-12-25",
      file: {
        name: "report.html",
        mimeType: "text/html",
        buffer: Buffer.from("<html><body>新版本</body></html>"),
      },
    },
  });
  expect(replace.status()).toBe(200);
  await button(page, "添加整篇批注").click();
  await body.fill("旧版批注");
  await button(page, "保存").click();
  await expect(page.getByText(/汇报已更新/)).toBeVisible();
  await expect(body).toHaveValue("旧版批注");
  await page.reload();
  await button(page, "开始复核").click();
  await expect(page.locator(".review-item-card")).toHaveCount(2);
  await expect(button(page, "旧版复核")).toBeVisible();
  await expect(page.getByPlaceholder("输入批注…")).toHaveCount(0);
});

// 两幅模拟画布使用同一张卡片，模式切换时异步重建取景，验证还原顺序和目标隔离。
test("图钉只恢复目标视图，并在模式就绪后还原相机", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await startReview(
    page,
    "frame",
    `
    <div style="display:flex">
      <div id="left" style="width:300px;height:240px"></div>
      <div>
        <div id="right" style="width:300px;height:240px"></div>
        <div class="camera-tools">
          <button data-mode="0" aria-pressed="false">单体</button>
          <button data-mode="1" aria-pressed="true">结合界面</button>
        </div>
      </div>
    </div>
    <script>
      window.$3Dmol = { createViewer(el) {
        return { getView: () => [0,0,0,Number(el.dataset.zoom || 80),0,0,0,1], setView: v => el.dataset.zoom = String(v[3]) };
      }};
      const target = document.getElementById("right");
      window.$3Dmol.createViewer(document.getElementById("left"));
      window.$3Dmol.createViewer(target);
      const buttons = document.querySelectorAll(".camera-tools button");
      for (const button of buttons) button.onclick = () => {
        for (const b of buttons) b.setAttribute("aria-pressed", String(b === button));
        target.dataset.ready = "false";
        if (target.hasAttribute("data-hold")) return;
        requestAnimationFrame(() => {
          target.dataset.zoom = "10";
          target.dataset.ready = "true";
        });
      };
    </script>`,
  );
  const frame = page.frameLocator(".report-frame");
  await button(page, "图钉").click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  const box = (await frame.locator("#right").boundingBox())!;
  await page.mouse.click(box.x + 100, box.y + 100);
  const inline = frame.getByPlaceholder("输入批注…");
  await inline.fill("检查界面");
  await inline.press("Control+Enter");
  const note = page.getByText("检查界面", { exact: true });
  await expect(note).toBeVisible();
  for (const pin of [
    page.locator(".review-pin-dot"),
    frame.locator(".badge"),
  ]) {
    await expect(pin).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(pin).toHaveCSS("background-color", "rgb(255, 59, 48)");
  }
  await button(page, "选择").click();
  await frame.getByText("单体").click();
  await expect(frame.locator("#right")).toHaveAttribute("data-zoom", "10");
  await note.click();
  await expect(frame.getByText("结合界面")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(frame.locator("#right")).toHaveAttribute("data-zoom", "80");
  await expect(frame.locator("#left")).not.toHaveAttribute("data-zoom", "80");
  await button(page, "审阅目录").click();
  await page.getByRole("menuitem", { name: "返回刚才的位置" }).click();
  await expect(frame.getByText("单体")).toHaveAttribute("aria-pressed", "true");
  const right = frame.locator("#right");
  await expect(right).toHaveAttribute("data-zoom", "10");
  await expect(right).toHaveAttribute("data-ready", "true");
  // 模型仍在加载时读者已经接手操作，迟到的就绪通知不能再覆盖取景。
  await right.evaluate((node) => node.setAttribute("data-hold", ""));
  await note.click();
  await expect(right).toHaveAttribute("data-ready", "false");
  await right.click();
  await right.evaluate(async (node) => {
    node.setAttribute("data-zoom", "57");
    node.setAttribute("data-ready", "true");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await expect(right).toHaveAttribute("data-zoom", "57");
});

test("审阅表单等高，密码可自定，修改姓名保留已有密码", async ({ page }) => {
  await startReview(page, "bare");
  await page.getByPlaceholder("输入批注…").fill("第一条");
  await button(page, "保存").click();
  await button(page, "更多审阅操作").click();
  await page.getByRole("menuitem", { name: "审阅设置" }).click();

  const dialog = page.getByRole("dialog");
  const toggle = dialog.getByRole("switch", { name: "4 位密码保护" });
  const code = dialog.getByRole("textbox", { name: "审阅密码" });
  const generate = dialog.getByRole("button", { name: "换一组审阅密码" });
  const rows = dialog.locator(".input, .review-option-row");
  const rowHeights = () =>
    rows.evaluateAll((els) => els.map((el) => getComputedStyle(el).height));
  await expect(generate).toBeDisabled();
  await expect(code).toBeDisabled();
  const heights = await rowHeights();
  expect(heights).toHaveLength(4);
  expect(new Set(heights).size).toBe(1);
  await toggle.click();
  await expect(code).toHaveValue(/^[A-Z2-9]{4}$/);
  await generate.click();
  await expect(code).toHaveValue(/^[A-Z2-9]{4}$/);
  const remove = button(page, "删除记录");
  await remove.hover();
  const left = (locator: Locator) =>
    locator.evaluate((el) => el.getBoundingClientRect().left);
  expect(await left(remove)).toBe(
    await left(dialog.locator("#review-set-title")),
  );
  const right = (locator: Locator) =>
    locator.evaluate((el) => el.getBoundingClientRect().right);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 850 });
    const field = dialog.locator("#review-set-title");
    const close = dialog.getByRole("button", { name: "关闭", exact: true });
    await close.hover();
    expect(await right(close)).toBe(await right(field));
    expect(await right(button(page, "保存"))).toBe(await right(field));
    expect(await left(remove)).toBe(await left(field));
  }
  await page.setViewportSize({ width: 1280, height: 850 });
  await code.fill("a2");
  await button(page, "保存").click();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "请输入 4 位" }),
  ).toBeVisible();
  await code.fill("a2b3");
  await expect(code).toHaveValue("A2B3");
  const change = page.waitForRequest(
    (req) => req.method() === "PATCH" && req.url().includes("/api/reviews/"),
  );
  expect(await rowHeights()).toEqual(heights);
  await button(page, "保存").click();
  await expect(dialog).toBeHidden();

  await button(page, "更多审阅操作").click();
  await page.getByRole("menuitem", { name: "审阅设置" }).click();
  expect((await change).postDataJSON().passcode).toBe("A2B3");
  await expect(code).toHaveValue("");
  await expect(code).toHaveAttribute("placeholder", "已设置");
  await dialog.locator("#review-set-title").fill("第二轮");
  const patch = page.waitForRequest(
    (req) => req.method() === "PATCH" && req.url().includes("/api/reviews/"),
  );
  await button(page, "保存").click();
  expect((await patch).postDataJSON()).not.toHaveProperty("passcode");
  await expect(dialog).toBeHidden();

  await button(page, "返回审阅列表").click();
  await button(page, "新建审阅").click();
  await toggle.click();
  await expect(code).toHaveValue(/^[A-Z2-9]{4}$/);
  await code.fill("");
  await dialog.locator("#review-create-title").fill("新建密码测试");
  await button(page, "开始审阅").click();
  await expect(dialog.getByText("请输入 4 位字母或数字")).toBeVisible();
  await code.fill("01cd");
  await expect(code).toHaveValue("01CD");
  expect(await rowHeights()).toEqual(heights.slice(0, 3));
  await button(page, "开始审阅").click();
  await expect(dialog).toBeHidden();
});

test("重复文字跨行内标签划词后，重新打开仍标注实际选中的第二处", async ({ page }) => {
  await startReview(
    page,
    "frame",
    '<p>甲组：重复样本，需复测</p><div style="height:170px"></div>' +
      '<p id="second">乙组：<span>重复</span><strong>样本</strong>，已确认</p>',
  );
  const frame = page.frameLocator(".report-frame");
  await button(page, "选择").click();
  await expect(frame.locator(".capture.on")).toHaveCount(0);
  const target = frame.locator("#second span");
  await target.evaluate((span) => {
    const range = document.createRange();
    range.setStart(span.firstChild!, 0);
    range.setEnd(span.nextElementSibling!.firstChild!, 2);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await frame.getByRole("button", { name: "批注选中内容" }).click();
  await frame.getByPlaceholder("输入批注…").fill("核对乙组");
  await frame.getByRole("button", { name: "保存", exact: true }).click();
  const note = page.getByText("核对乙组", { exact: true });
  await expect(note).toBeVisible();
  await page.goto(await copyAnnotationLink(page, 1));
  await expect(note).toBeVisible();
  const highlight = frame.locator(".hit-fill").first();
  await expect(highlight).toBeVisible();
  await expect.poll(async () => {
    const box = await highlight.boundingBox();
    const text = await target.boundingBox();
    return box && text && Math.abs(box.y - text.y) < 3 && Math.abs(box.x - text.x) < 3;
  }).toBe(true);
});

test("划词批注的短错误不移动操作，输入和拖动均可扩展编辑框", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await startReview(
    page,
    "frame",
    '<p>选中这段文字进行批注</p><div style="height:2100px"></div>',
  );
  const frame = page.frameLocator(".report-frame");
  await button(page, "选择").click();
  await frame.locator(".card p").click({ clickCount: 3 });
  await frame.getByRole("button", { name: "批注选中内容" }).click();
  const editor = frame.locator(".inline-composer");
  const input = frame.getByPlaceholder("输入批注…");
  const save = frame.getByRole("button", { name: "保存", exact: true });
  const cancel = frame.getByRole("button", { name: "取消", exact: true });
  const grip = frame.getByRole("button", { name: /调整批注框大小/ });
  const error = frame.getByRole("alert");
  await expect(input).toBeFocused();
  const initial = (await input.boundingBox())!;
  const buttons = () => Promise.all([cancel.boundingBox(), save.boundingBox()]);
  const before = await buttons();
  expect(before[0]!.y - initial.y - initial.height).toBe(8);
  await save.click();
  await expect(error).toHaveText("请输入批注内容");
  await expect(input).toHaveCSS("border-color", "rgb(217, 26, 16)");
  expect(await buttons()).toEqual(before);
  await input.hover();
  await page.mouse.wheel(0, 250);
  await save.hover();
  await page.mouse.wheel(0, 250);
  await input.fill("第一行");
  expect(await input.evaluate(() => window.scrollY)).toBe(0);
  await expect(error).toBeEmpty();
  expect(await buttons()).toEqual(before);
  await input.fill("输入较长的批注，确认换行后仍能看清全部文字。".repeat(5));
  await expect
    .poll(async () => (await input.boundingBox())!.height)
    .toBeGreaterThan(initial.height);
  expect(await input.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(
    true,
  );
  await input.fill("短批注");
  await expect
    .poll(async () => (await input.boundingBox())!.height)
    .toBe(initial.height);
  const handle = (await grip.boundingBox())!;
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await input.boundingBox())!.width)
    .toBe(initial.width + 60);
  expect((await input.boundingBox())!.height).toBe(initial.height + 40);
  await grip.press("Enter");
  await expect.poll(async () => (await editor.boundingBox())!.width).toBe(320);
  await expect(input).toHaveValue("短批注");
  await input.press("Escape");
  await expect(input).toBeHidden();
  await frame.getByRole("button", { name: "继续批注" }).click();
  await expect(input).toHaveValue("短批注");
  await cancel.click();
  await expect(input).toBeHidden();
  await button(page, "撤销").click();
  await expect(input).toHaveValue("短批注");
});

test("侧栏批注的错误与两字按钮共用一行，章节菜单隔离滚轮", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 720 });
  const chapters = Array.from(
    { length: 16 },
    (_, i) => `<h2>章节 ${i + 1}</h2>`,
  );
  await startReview(
    page,
    "frame",
    chapters.join("") + '<div style="height:1800px"></div>',
  );
  await button(page, "章节 / 整篇").click();
  const editor = page.locator(".review-composer");
  const input = editor.getByRole("textbox");
  const save = editor.getByRole("button", { name: "保存", exact: true });
  const cancel = editor.getByRole("button", { name: "取消" });
  const error = editor.getByRole("alert");
  await expect(input).toBeVisible();
  const initial = (await input.boundingBox())!;
  const before = (await save.boundingBox())!;
  expect(before.y - initial.y - initial.height).toBe(8);
  expect(before).toMatchObject({ width: 48, height: 28 });
  expect(await cancel.boundingBox()).toMatchObject({
    width: 48,
    height: 28,
    y: before.y,
  });
  await save.click();
  await expect(error).toHaveText("请输入批注内容");
  await expect(input).toHaveCSS("border-color", "rgb(217, 26, 16)");
  expect(await save.boundingBox()).toEqual(before);
  const msg = (await error.boundingBox())!;
  expect(msg.x + msg.width).toBeLessThan((await cancel.boundingBox())!.x);
  await input.fill("章节批注");
  await expect(error).toBeEmpty();
  expect(await save.boundingBox()).toEqual(before);

  const trigger = editor.getByRole("combobox", { name: "批注范围" });
  await trigger.click();
  const list = page.getByRole("listbox");
  await expect(list.getByRole("option")).toHaveCount(18);
  await expectOptionRows(list.getByRole("option"), 32);
  const frame = page.frameLocator(".report-frame").locator("body");
  const positions = () =>
    Promise.all([
      page.evaluate(() => window.scrollY),
      frame.evaluate(() => window.scrollY),
      page.locator(".review-drawer-body").evaluate((el) => el.scrollTop),
    ]);
  const original = await positions();
  await list.hover();
  await page.mouse.wheel(0, 100);
  const offset = () => list.evaluate((el) => el.scrollTop);
  await expect.poll(offset).toBeGreaterThan(0);
  const last = list.getByRole("option").last();
  const first = list.getByRole("option").first();
  await page.keyboard.press("End");
  await expect(last).toBeInViewport();
  // 等待真实滚轮事件到达列表底部，再发送下一次按键。
  const max = await list.evaluate((el) => el.scrollHeight - el.clientHeight);
  await page.mouse.wheel(0, 150);
  await expect.poll(offset).toBe(max);
  await page.keyboard.press("Home");
  await expect(first).toBeInViewport();

  // 从触发器滚动不会改变活动项。再次按 Home 也应将它带回视野。
  await trigger.hover();
  await page.keyboard.press("Home");
  await expect(first).toBeFocused();
  await page.mouse.wheel(0, 150);
  await expect(first).not.toBeInViewport();
  await page.keyboard.press("Home");
  await expect(first).toBeInViewport();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await page.mouse.wheel(0, -150);
  await expect(last).not.toBeInViewport();
  await page.keyboard.press("End");
  await expect(last).toBeInViewport();
  expect(await positions()).toEqual(original);
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(input).toHaveValue("章节批注");
});

test("标注色在图钉和侧栏同步，解决后转绿，重新打开恢复所选色", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 780 });
  await startReview(page, "frame", '<div style="height:500px"></div>');
  const frame = page.frameLocator(".report-frame");
  const picker = button(page, "选择标注颜色");
  await picker.click();
  const swatch = page.getByRole("menuitemradio", { name: "橙色" });
  const selected = await swatch
    .locator("span")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  await swatch.click();
  await expect(page.getByRole("menu", { name: "标注颜色" })).toBeHidden();
  await button(page, "图钉").click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  await frame.locator(".capture.on").click({ position: { x: 400, y: 260 } });
  await frame.getByPlaceholder("输入批注…").fill("示例批注");
  await frame.getByRole("button", { name: "保存", exact: true }).click();

  async function checkColor(color: string) {
    for (const pin of [
      page.locator(".review-pin-dot"),
      frame.locator(".badge"),
    ]) {
      await expect(pin).toHaveCSS("background-color", color);
      await expect(pin).toHaveCSS("color", "rgb(255, 255, 255)");
    }
  }
  await checkColor(selected);
  await button(page, "全部 1").click();
  await button(page, "标记解决").click();
  await checkColor("rgb(0, 163, 69)");
  await button(page, "已解决").click();
  await checkColor(selected);

  await button(page, "选择").click();
  await button(page, "收折审阅面板").click();
  await frame.locator(".badge").hover();
  const preview = frame.locator(".pin-preview-num");
  await expect(preview).toHaveCSS("background-color", selected);
  await expect(preview).toHaveCSS("color", "rgb(255, 255, 255)");
});

test("连续换色按版本串行提交，刷新保留最后一次选择", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 780 });
  await startReview(page, "frame", '<div style="height:500px"></div>');
  const frame = page.frameLocator(".report-frame");
  await button(page, "图钉").click();
  await frame.locator(".capture.on").click({ position: { x: 400, y: 260 } });
  const body = "连续换色" + randomUUID();
  await frame.getByPlaceholder("输入批注…").fill(body);
  await frame.getByRole("button", { name: "保存", exact: true }).click();
  const pin = page.locator(".review-pin-dot");
  await expect(pin).toBeVisible();
  await button(page, "选择").click();

  let release!: () => void;
  const paused = new Promise<void>((resolve) => { release = resolve; });
  const versions: string[] = [];
  let firstSaved = "";
  await page.route("**/api/reviews/*/items/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    versions.push(route.request().postDataJSON().expectedUpdate);
    if (versions.length !== 1) return route.continue();
    await paused;
    const response = await route.fetch();
    firstSaved = (await response.json()).item.updatedAt;
    await route.fulfill({ response });
  });
  async function selectColor(name: string) {
    await button(page, "选择标注颜色").click();
    const color = page.getByRole("menuitemradio", { name });
    const value = await color.locator("span").evaluate((el) => getComputedStyle(el).backgroundColor);
    await color.click();
    await expect(pin).toHaveCSS("background-color", value);
    return value;
  }
  let last: string;
  try {
    await selectColor("橙色");
    await expect.poll(() => versions.length).toBe(1);
    last = await selectColor("蓝色");
    expect(versions).toHaveLength(1);
  } finally {
    release();
  }
  await expect.poll(() => versions.length).toBe(2);
  expect(versions[0]).toBeTruthy();
  expect(versions[1]).toBe(firstSaved);
  await expect.poll(async () => {
    const { rows } = await db.query(
      "SELECT anchor_payload->>'color' AS color FROM report_review_items WHERE body = $1",
      [body],
    );
    return rows[0]?.color;
  }).toBe("accent");
  await page.reload();
  await expect(pin).toHaveCSS("background-color", last);
});

async function continueReading(page: Page) {
  await button(page, "阅读目录").click();
  await page.getByRole("region", { name: "阅读导航" })
    .getByRole("button", { name: "继续上次阅读", exact: true }).click();
  await expect(button(page, "阅读目录")).toBeFocused();
}

test("重开默认从头阅读，目录主动续读，损坏记录不提供入口", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:3100px"></div>',
  );
  const url = "/view/" + slug;
  await page.goto(url);
  const shell = page.locator(".report-viewer-shell");
  const body = page.frameLocator(".report-frame").locator("body");
  await expect(shell).not.toHaveAttribute("inert", "");
  await body.evaluate(() => window.scrollTo(0, 1450));
  const saved = () =>
    page.evaluate(() =>
      Object.keys(localStorage).find(
        (key) =>
          key.startsWith("workspace:v1:reading:") &&
          JSON.parse(localStorage.getItem(key)!).y === 1450,
      ),
    );
  await expect.poll(saved).toBeTruthy();
  const key = (await saved())!;
  // 服务端直接输出沙箱。延迟脚本尚未执行时，正文与导航已可见。
  const response = await page.request.get(url);
  expect(await response.text()).toMatch(/<iframe[^>]*class="report-frame"/);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/report/*/slow.js", async (route) => {
    await blocked;
    await route.fulfill({ contentType: "application/javascript", body: "" });
  });
  await page.route("**/report/*/report.html", async (route) => {
    const original = await route.fetch();
    await route.fulfill({
      response: original,
      body: (await original.text()).replace(
        "</head>",
        '<script defer src="./slow.js"></script></head>',
      ),
    });
  }, { times: 1 });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await expect(body.locator("h2")).toBeVisible();
    await expect(body).toHaveCSS("visibility", "visible");
    await expect(page.locator(".report-frame")).toHaveCSS("opacity", "1");
    await expect(button(page, "阅读目录")).toBeVisible();
    await expect(body.locator("[data-viewer-header] button[data-action=back]")).toBeVisible();
    expect(await body.evaluate(() => document.readyState)).toBe("interactive");
  } finally {
    release();
  }
  await page.waitForLoadState("load");
  await button(page, "阅读目录").click();
  const resume = button(page, "继续上次阅读");
  await expect(resume).toBeVisible();
  expect(await body.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press("Escape");
  // 本次浏览更新下一次进度，不能让「上次」指向刚滚到的位置。
  await body.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage[k]).y, key)).toBe(600);
  await continueReading(page);
  await expect.poll(() => body.evaluate(() => window.scrollY)).toBe(1450);
  await button(page, "阅读目录").click();
  await expect(resume).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button(page, "返回刚才的位置").click();
  await expect.poll(() => body.evaluate(() => window.scrollY)).toBe(600);
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage[k]).y, key)).toBe(600);
  await page.goto("/home");
  await page.evaluate((k) => localStorage.setItem(k, "{"), key);
  await page.goto(url);
  await button(page, "阅读目录").click();
  await expect(page.locator(".reading-list button").first()).toBeVisible();
  await expect(resume).toHaveCount(0);
  await expect(body.locator("h2")).toBeInViewport();
});

test("页首仅搜索条件变化时也可续读并返回原视图", async ({ page }) => {
  const slug = await startReview(page, "frame", '<input type="search" id="query">');
  const url = "/view/" + slug;
  await page.goto(url);
  const input = page.frameLocator(".report-frame").locator("#query");
  await button(page, "阅读目录").click();
  await expect(page.locator(".reading-list button").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await input.fill("样本");
  await expect.poll(() => page.evaluate(() =>
    Object.keys(localStorage).some((key) =>
      key.startsWith("workspace:v1:reading:") && localStorage[key].includes("样本"),
    ),
  )).toBe(true);
  await page.goto("/home");
  await page.goto(url);
  await expect(input).toHaveValue("");
  await continueReading(page);
  await expect(input).toHaveValue("样本");
  await button(page, "返回刚才的位置").click();
  await expect(input).toHaveValue("");
});

test("更新汇报版本后不沿用旧进度", async ({ page }) => {
  const slug = await startReview(page, "frame", '<div style="height:2400px"></div>');
  const path = "/view/" + slug;
  await page.goto(path);
  const frame = page.frameLocator(".report-frame");
  await frame.locator("body").evaluate(() => window.scrollTo(0, 880));
  await expect(button(page, "回到顶部")).toBeVisible();
  // 回顶开关独立于进度保存，直接确认待测的上一版本已有进度。
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(
    (key) => key.startsWith("workspace:v1:reading:") && JSON.parse(localStorage[key]).y === 880,
  ))).toBe(true);
  await page.goto(path);
  await button(page, "阅读目录").click();
  await expect(button(page, "继续上次阅读")).toBeVisible();
  const response = await page.request.patch("/api/reports/" + slug, {
    headers: { ...{ Origin: new URL(page.url()).origin }, "Idempotency-Key": crypto.randomUUID(), "If-Match": '"1"' },
    multipart: {
      title: "审阅验收",
      date: "2026-12-25",
      file: {
        name: "report.html",
        mimeType: "text/html",
        buffer: Buffer.from('<html><body><h2>新章节</h2><div style="height:2600px"></div></body></html>'),
      },
    },
  });
  expect(response.status()).toBe(200);
  await page.goto(path);
  await expect(frame.locator("h2")).toBeInViewport();
  await button(page, "阅读目录").click();
  await expect(page.locator(".reading-list")).toContainText("新章节");
  await expect(button(page, "继续上次阅读")).toHaveCount(0);
});

test("首次打开顶栏交接只占一行，回执延迟时正文位置不变", async ({ page }) => {
  const slug = await uploadReviewReport(page, "frame");
  // 卡住子文档已经就绪、父页尚未处理回执的瞬间，直接检查绘制位置。
  await page.addInitScript((key) => {
    if (window !== window.top) return;
    function measure() {
      const frame = document.querySelector(".report-frame");
      if (frame && frame.getBoundingClientRect().top !== 0)
        document.documentElement.dataset.shifted = "true";
      if (!frame?.hasAttribute("data-document-ready")) requestAnimationFrame(measure);
    }
    requestAnimationFrame(measure);
    const hold = (event: MessageEvent) => {
      if (!event.data?.[key]) return;
      event.stopImmediatePropagation();
      document.documentElement.dataset.held = "true";
      window.addEventListener("release-header", () => {
        window.removeEventListener("message", hold, true);
        window.dispatchEvent(new MessageEvent("message", {
          data: event.data, source: event.source, origin: event.origin,
        }));
      }, { once: true });
    };
    window.addEventListener("message", hold, true);
  }, REPORT_MESSAGE.documentReady);
  await page.goto("/view/" + slug);
  await expect(page.locator("html")).toHaveAttribute("data-held", "true");
  const outer = page.locator(".rpt-sys-head");
  const frame = page.frameLocator(".report-frame");
  const inner = frame.locator("[data-viewer-header]");
  const content = frame.locator("h2");
  await expect(outer.getByRole("heading")).toHaveText("审阅验收");
  await expect(content).toBeInViewport();
  const before = await content.boundingBox();
  const slot = await outer.boundingBox();
  expect(slot).not.toBeNull();
  expect(await inner.boundingBox()).toEqual(slot);
  expect(await outer.evaluate((header) => {
    const box = header.getBoundingClientRect();
    const front = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return header.contains(front) && getComputedStyle(header).backgroundColor !== "rgba(0, 0, 0, 0)";
  })).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("release-header")));
  await expect(outer).toBeHidden();
  await expect(inner.getByRole("heading")).toHaveText("审阅验收");
  await expect(inner.getByRole("button", { name: "返回" })).toBeVisible();
  expect(await content.boundingBox()).toEqual(before);
  expect(await page.locator("html").getAttribute("data-shifted")).toBeNull();
  const loaded = page.waitForEvent("framenavigated", (child) => child.parentFrame() === page.mainFrame());
  await content.evaluate(() => window.location.reload());
  await loaded;
  await expect(inner.getByRole("heading")).toHaveText("审阅验收");
  await expect(outer).toBeHidden();
});

test("回到顶部按正文固定距离切换，不等待慢脚本和阅读进度采样", async ({ page }) => {
  const top = button(page, "回到顶部");
  const body = page.frameLocator(".report-frame").locator("body");
  for (const height of [640, 1080]) {
    await page.setViewportSize({ width: 1440, height });
    const slug = await uploadReviewReport(page, "frame",
      '<div style="height:' + height * 4 + 'px"></div>');
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/report/*/deferred.js", async (route) => {
      await blocked;
      await route.fulfill({ contentType: "application/javascript", body: "" });
    }, { times: 1 });
    await page.route("**/report/*/report.html", async (route) => {
      const original = await route.fetch();
      await route.fulfill({
        response: original,
        body: (await original.text()).replace("</head>",
          '<script defer src="./deferred.js"></script></head>'),
      });
    }, { times: 1 });
    try {
      await page.goto("/view/" + slug, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".report-frame[data-document-ready]")).toBeVisible();
      await expect(button(page, "阅读目录")).toBeVisible();
      const scroll = (y: number) => body.evaluate((_, y) => window.scrollTo(0, y), y);
      await scroll(319);
      await expect(top).toHaveCount(0);
      await scroll(320);
      await expect(top).toBeVisible();
      await scroll(319);
      await expect(top).toHaveCount(0);
      await scroll(320);
      await expect(top).toBeVisible();
    } finally {
      release();
    }
    await page.waitForLoadState("load");
    await expect(top).toBeVisible();
    await top.click();
    await expect.poll(() => body.evaluate(() => window.scrollY)).toBe(0);
    await expect(top).toHaveCount(0);
  }
});

test("父页脚本未启动也能阅读、返回并通过历史记录重新打开", async ({
  browser,
  page,
}) => {
  const slug = await startReview(page, "frame");
  const reader = await browser.newPage({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  try {
    const url = new URL("/view/" + slug, page.url()).href;
    await reader.goto(url);
    const heading = reader.frameLocator(".report-frame").locator("h2");
    const back = reader.getByRole("link", { name: "返回" });
    await expect(heading).toHaveText("测试章节");
    await expect(heading).toBeInViewport();
    await back.click();
    await expect(reader).toHaveURL(/\/home$/);
    await reader.goBack();
    await expect(reader).toHaveURL(url);
    await expect(heading).toBeInViewport();
    await expect(back).toBeVisible();
  } finally {
    await reader.close();
  }
});

test("未收到文档回执时保留正文和返回入口，重新加载后恢复正常导航", async ({ page }) => {
  const slug = await startReview(page, "frame");
  await page.route("**/report/*/report.html", async (route) => {
    // 模拟未能启动桥接的文档。即使 iframe 触发 load，也不能提前撤下备用导航。
    await route.fulfill({
      response: await route.fetch(),
      body: '<!doctype html><meta charset="utf-8"><h2>可读正文</h2>',
    });
  }, { times: 1 });
  await page.goto("/view/" + slug);
  const frame = page.frameLocator(".report-frame");
  const back = page.locator(".rpt-sys-head a");
  await expect(back).toBeVisible();
  const body = frame.getByText("可读正文");
  await expect(body).toBeVisible();
  await expect(button(page, "重新加载")).toBeVisible({ timeout: 12000 });
  const header = await page.locator(".rpt-sys-head").boundingBox();
  await expect(body).toBeInViewport();
  expect((await body.boundingBox())!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await button(page, "重新加载").click();
  await expect(frame.locator("h2")).toHaveText("测试章节");
  await expect(frame.locator("[data-viewer-header] button[data-action=back]")).toBeVisible();
  await expect(back).toBeHidden();
  await expect(button(page, "重新加载")).toHaveCount(0);
});

test("阅读快捷入口随滚动或超时收起，目录保留操作与返回点", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:1700px"></div><h2>第二章</h2><div style="height:2300px"></div>',
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  const url = "/view/" + slug;
  await page.goto(url);
  const tools = button(page, "阅读目录");
  const back = button(page, "返回刚才的位置");
  const toTop = button(page, "回到顶部");
  const y = () =>
    page
      .frameLocator(".report-frame")
      .locator("body")
      .evaluate(() => window.scrollY);
  await expect(toTop).toHaveCount(0);
  await tools.click();
  await page.locator(".reading-list button").last().click();
  await expect.poll(y).toBeGreaterThan(1500);
  await expect(back).toBeVisible();
  await expect(toTop).toHaveCount(0);
  await expect(back).toHaveText("");
  await expect(back.locator("svg")).toBeVisible();
  const bounds = await back.boundingBox();
  expect(bounds?.width).toBe(bounds?.height);
  const before = await y();
  await page.mouse.move(350, 350);
  await page.mouse.wheel(0, 420);
  await expect.poll(y).toBeGreaterThan(before + 180);
  await expect(back).toBeVisible();
  await page.mouse.wheel(0, -420);
  await expect.poll(y).toBe(before);
  await expect(back).toBeVisible();
  await page.mouse.wheel(0, 1800);
  await expect.poll(y).toBeGreaterThan(before + 1100);
  await back.hover();
  await expect(back).toBeVisible();
  await page.mouse.move(350, 350);
  await expect(back).toHaveCount(0, { timeout: 11000 });
  await expect(toTop).toBeVisible();
  await expect(toTop).toHaveText("");
  await expect(toTop.locator("svg")).toBeVisible();
  const topBounds = await toTop.boundingBox();
  expect(topBounds).toEqual(bounds);
  await tools.click();
  await back.click();
  await expect.poll(y).toBe(0);
  await expect(toTop).toHaveCount(0);

  await page.mouse.move(350, 350);
  await page.mouse.wheel(0, 540);
  await expect.poll(y).toBeGreaterThan(300);
  await expect(toTop).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some(
          (key) =>
            key.startsWith("workspace:v1:reading:") &&
            JSON.parse(localStorage.getItem(key)!).y > 300,
        ),
      ),
    )
    .toBe(true);
  await page.goto(url);
  await expect.poll(y).toBe(0);
  await expect(toTop).toHaveCount(0);
  await page.frameLocator(".report-frame").locator("body").evaluate(() => window.scrollTo(0, 540));
  await expect(toTop).toBeVisible();
  const topBeforeClick = await toTop.boundingBox();
  await toTop.click();
  await expect.poll(y).toBe(0);
  await expect(toTop).toHaveCount(0);
  await expect(back).toBeVisible();
  // 返回刚才的位置在原槽位无缝接替回到顶部，不发生横向或纵向跳动。
  expect(await back.boundingBox()).toEqual(topBeforeClick);
  // 点击当前所在章节（原地微小位移）不重复压入返回点；手动滚回返回点附近自动收起返回入口。
  await page.mouse.move(350, 350);
  await page.mouse.wheel(0, 540);
  await expect.poll(y).toBeGreaterThan(300);
  await expect(back).toHaveCount(0);
  await expect(toTop).toBeVisible();
});

test("目录跳转和手动续读可返回，临时指示不创建批注", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:1400px"></div><h2>第二章</h2><div style="height:1300px"></div>',
  );
  await page.goto(`/view/${slug}`);
  const tools = button(page, "阅读目录");
  await expect(tools).toHaveText("");
  const dock = page.locator(".reading-dock");
  await expect(dock.locator("button")).toHaveCount(3);
  await expect(dock.locator(".dock-divider")).toHaveCount(0);
  await expect(button(page, "激光笔")).toHaveCount(0);
  await expect(button(page, "聚焦")).toHaveCount(0);
  await tools.click();
  await expect(button(page, "分享当前位置")).toHaveText("分享位置");
  for (const label of ["演讲模式", "审阅", "阅读目录"]) {
    await expect(
      button(page, label).locator("svg[aria-hidden=true]"),
    ).toBeVisible();
  }
  await expect(page.locator(".reading-dock")).toHaveCSS("gap", "2px");
  const chapters = page.locator(".reading-list button");
  await chapters.last().hover();
  await expect(chapters.first()).toHaveAttribute("aria-current", "true");
  await expectOptionRows(chapters, 28);
  await chapters.last().click();
  const y = () =>
    page
      .frameLocator(".report-frame")
      .locator("body")
      .evaluate(() => window.scrollY);
  await expect.poll(y).toBeGreaterThan(1300);
  await tools.click();
  await expect(chapters.last()).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await button(page, "返回刚才的位置").click();
  await expect.poll(y).toEqual(0);
  // 进入演讲模式验收激光笔 + 聚焦叠加 + 逐笔撤销，退出后还原阅读底栏
  await button(page, "演讲模式").click();
  await button(page, "激光笔").click();
  await page.mouse.move(200, 200);
  await page.mouse.down();
  await page.mouse.move(400, 260, { steps: 12 });
  await page.mouse.up();
  const ink = page.locator("canvas.reading-pointer");
  const pixel = (x: number, y: number) =>
    ink.evaluate(
      (el: HTMLCanvasElement, [x, y]) => {
        const dpr = window.devicePixelRatio;
        return el.getContext("2d")!.getImageData(x * dpr, y * dpr, 1, 1)
          .data[3];
      },
      [x, y] as const,
    );
  await expect.poll(() => pixel(300, 230)).toBeGreaterThan(0);
  await page.mouse.move(280, 360);
  await expect.poll(() => pixel(280, 360)).toBeGreaterThan(0);
  expect(await pixel(300, 230)).toBeGreaterThan(0);
  await page.mouse.down();
  await page.mouse.move(480, 360, { steps: 8 });
  await page.mouse.up();
  await page.mouse.move(440, 470);
  // 激光光点停留在当前指针处，之前路过的余晖拖尾会淡出，而按住画出的笔迹继续保留。
  await expect.poll(() => pixel(280, 360)).toBeGreaterThan(0);
  expect(await pixel(380, 360)).toBeGreaterThan(0);
  // 开启聚焦不取消激光笔：选区时画布让出点击，拖完锁定后即可在聚焦区上直接继续激光指示。
  await button(page, "聚焦").click();
  await expect(ink).toHaveAttribute("data-mode", "passive");
  const undo = button(page, "撤销上一笔");
  await expect(undo).toBeEnabled();
  await page.mouse.move(180, 180);
  await page.mouse.down();
  await page.mouse.move(540, 420, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".reading-spotlight")).toBeVisible();
  await expect(ink).toHaveAttribute("data-mode", "laser");
  expect(await pixel(300, 230)).toBeGreaterThan(0);
  expect(await pixel(380, 360)).toBeGreaterThan(0);
  // 关闭激光笔保留聚焦，并可继续逐笔撤销已有笔迹。
  await button(page, "激光笔").click();
  await expect(page.locator(".reading-spotlight")).toBeVisible();
  await undo.click();
  await expect.poll(() => pixel(380, 360)).toBe(0);
  expect(await pixel(300, 230)).toBeGreaterThan(0);
  await page.keyboard.press("Meta+z");
  await expect.poll(() => pixel(300, 230)).toBe(0);
  await expect(undo).toBeDisabled();
  await button(page, "聚焦").click();
  await button(page, "激光笔").click();
  await expect(undo).toBeDisabled();
  await page.mouse.click(240, 240);
  await expect(undo).toBeEnabled();
  await page.keyboard.press("Control+z");
  await expect(undo).toBeDisabled();
  await button(page, "退出演讲模式").click();
  await expect(page.locator(".reading-pointer")).toHaveCount(0);
  await expect(dock.locator("button")).toHaveCount(3);
  await tools.click();
  await page.locator(".reading-list button").last().click();
  await tools.click();
  await expect(chapters.last()).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await page.goto(`/view/${slug}`);
  await expect.poll(y).toBe(0);
  await continueReading(page);
  await expect.poll(y).toBeGreaterThan(1300);
  await button(page, "返回刚才的位置").click();
  await expect.poll(y).toBe(0);
  await expect(button(page, "回到顶部")).toHaveCount(0);
  await tools.click();
  await expect(button(page, "继续上次阅读")).toHaveCount(0);
});

test("演讲计时跨后台节流保持准确，暂停不计时，双击归零", async ({ page }) => {
  const slug = await startReview(page, "frame");
  await page.clock.install();
  await page.goto("/view/" + slug);
  await button(page, "演讲模式").click();
  const clock = page.locator(".presenter-timer");
  await expect(clock).toHaveText("00:00");
  await page.clock.fastForward(65_000);
  await expect(clock).toHaveText("01:05");
  await clock.click();
  const paused = await clock.innerText();
  await page.clock.fastForward(32_000);
  await expect(clock).toHaveText(paused);
  await clock.dblclick();
  await expect(clock).toHaveText("00:00");
  await page.clock.fastForward(5_000);
  await expect(clock).toHaveText("00:05");
});

test("聚焦操作在顶边、滚动、叠加激光和缩放后均可直接使用", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 680 });
  const slug = await startReview(page, "frame", '<div style="height:2200px"></div>');
  await page.goto(`/view/${slug}`);
  const frame = page.frameLocator(".report-frame");
  await button(page, "演讲模式").click();
  await expect(frame.locator("html")).toHaveAttribute("data-viewer-presenting", "");
  await button(page, "聚焦").click();
  const actions = page.getByRole("group", { name: "聚焦操作" });
  const dock = page.locator(".presenter-dock");
  const close = button(page, "关闭聚焦");
  const reselect = button(page, "重新框选聚焦区域");
  async function expectReachable() {
    await expect(actions).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => {
      const a = (await actions.boundingBox())!;
      const d = (await dock.boundingBox())!;
      return a.y + a.height <= d.y && a.y >= 0 && a.x >= 0;
    }).toBe(true);
    await reselect.click({ trial: true });
    await close.click({ trial: true });
  }
  async function select(x: number, y: number, right: number, bottom: number) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(right, bottom, { steps: 4 });
    await page.mouse.up();
    await expectReachable();
  }
  await page.mouse.move(500, 160);
  await expect(page.locator(".reading-spotlight-preview")).toBeVisible();
  await page.mouse.click(500, 160);
  await expectReachable();
  await reselect.click();
  await expect(page.locator(".reading-spotlight-picker")).toBeVisible();
  await select(10, 8, 1098, 650);
  await reselect.hover();
  await expect(page.getByRole("tooltip", { name: "重选区域" })).toBeInViewport({ ratio: 1 });
  await expect(reselect).toHaveAccessibleDescription("重选区域");
  await actions.hover();
  await page.mouse.wheel(0, 160);
  await expect.poll(() => frame.locator("body").evaluate(() => window.scrollY)).toBeGreaterThan(80);
  await expectReachable();
  await page.keyboard.press("l");
  await expect(page.locator(".reading-pointer")).toHaveAttribute("data-mode", "laser");
  await expectReachable();
  await reselect.click();
  await expect(page.locator(".reading-spotlight-picker")).toBeVisible();
  await select(2, 2, 45, 105);
  await page.setViewportSize({ width: 390, height: 300 });
  await expectReachable();
  await close.click();
  await expect(actions).toHaveCount(0);
  await expect(page.locator(".reading-pointer")).toHaveAttribute("data-mode", "laser");
  await page.keyboard.press("v");
  await button(page, "聚焦").click();
  await select(35, 25, 375, 125);
  await close.focus();
  await page.keyboard.press("Enter");
  await expect(actions).toHaveCount(0);
});

test.describe("触屏演讲", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("轻点首张卡片即可聚焦，横屏窄窗口目录可以滚到最后一项", async ({ page }) => {
    const sections = Array.from({ length: 12 }, (_, i) => `<h2>章节 ${i + 1}</h2>`).join("");
    const slug = await startReview(page, "frame", sections);
    await page.setViewportSize({ width: 390, height: 720 });
    await page.goto(`/view/${slug}`);
    await button(page, "演讲模式").tap();
    await expect(page.frameLocator(".report-frame").locator("html")).toHaveAttribute("data-viewer-presenting", "");
    await button(page, "聚焦").tap();
    await page.touchscreen.tap(150, 70);
    const close = button(page, "关闭聚焦");
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.tap();
    await page.setViewportSize({ width: 480, height: 250 });
    await button(page, "阅读目录").tap();
    await expect(page.locator(".reading-pop")).toBeInViewport({ ratio: 1 });
    const last = page.locator(".reading-list button").last();
    await expect(last).toContainText("章节 12");
    await last.tap();
    await expect(page.locator(".reading-pop")).toHaveCount(0);
    await button(page, "退出演讲模式").tap();
  });
});

test("审阅工具栏方向键移动焦点，空格激活工具且不会触发画布平移", async ({ page }) => {
  await startReview(page, "frame");
  const bar = page.getByRole("toolbar", { name: "审阅标注工具栏" });
  const arrow = bar.getByRole("button", { name: "箭头", exact: true });
  const pen = bar.getByRole("button", { name: "画笔", exact: true });
  await arrow.press("Space");
  await expect(arrow).toHaveAttribute("aria-pressed", "true");
  await pen.press("Space");
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(arrow).toBeFocused();
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowLeft");
  const menu = button(page, "切换形状工具");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "形状工具" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

test("演讲工具栏只有一个 Tab 入口，焦点在工具栏时方向键不翻页", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:900px"></div></section><section class="card"><h2>第二张卡片</h2><div style="height:900px"></div>',
  );
  await page.goto(`/view/${slug}`);
  await button(page, "演讲模式").click();
  const bar = page.getByRole("toolbar", { name: "演讲控场栏" });
  const contents = button(page, "阅读目录");
  await expect(contents).toHaveText("01 / 02");
  const tabStops = () => bar.getByRole("button").evaluateAll((buttons) =>
    buttons.filter((b) => (b as HTMLElement).tabIndex >= 0 && !b.matches(":disabled")).length,
  );
  await expect.poll(tabStops).toBe(1);
  await button(page, "切换演示笔").press("Enter");
  const clearInk = page.getByRole("menuitem", { name: "清空全部笔迹" });
  await expect(clearInk).toBeDisabled();
  await expect(clearInk).toHaveCSS("cursor", "not-allowed");
  await page.keyboard.press("Escape");
  await contents.press("ArrowRight");
  const next = button(page, "下一张卡片");
  await expect(next).toBeFocused();
  await expect(contents).toHaveText("01 / 02");
  await page.keyboard.press("Enter");
  await expect(contents).toHaveText("02 / 02");
  await expect.poll(tabStops).toBe(1);
  await button(page, "退出演讲模式").press("ArrowRight");
  await expect(button(page, "上一张卡片")).toBeFocused();
  await page.keyboard.press("PageUp");
  await expect(contents).toHaveText("01 / 02");
});

test("演讲连续翻页按目标卡片推进，到达后允许手动回滚", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:950px"></div></section><section class="card" style="min-height:950px"><h2>第二张</h2></section><section class="card" style="min-height:950px"><h2>第三张</h2>',
  );
  await page.goto(`/view/${slug}`);
  await button(page, "演讲模式").click();
  const counter = button(page, "阅读目录");
  const body = page.frameLocator(".report-frame").locator("body");
  await expect(counter).toHaveText("01 / 03");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await expect(counter).toHaveText("03 / 03");
  await expect.poll(() => body.evaluate(() => scrollY)).toBeGreaterThan(1850);
  await page.mouse.move(300, 180);
  await page.mouse.wheel(0, -3000);
  await expect(counter).toHaveText("01 / 03");
});

test("窄屏和矮屏的控场栏、菜单和色板始终可达", async ({ page }) => {
  const slug = await startReview(page, "frame");
  await page.goto(`/view/${slug}`);
  await button(page, "演讲模式").click();
  const dock = page.locator(".presenter-dock");
  for (const [width, height] of [[480, 320], [390, 844], [320, 250], [900, 210]]) {
    await page.setViewportSize({ width, height });
    await expect(dock).toBeInViewport({ ratio: 1 });
    await expect(button(page, "退出演讲模式")).toBeInViewport({ ratio: 1 });
    for (const name of ["切换演示笔", "切换聚焦模式", "更多演讲操作", "画笔颜色"]) {
      const trigger = button(page, name);
      await trigger.click();
      const menu = dock.locator(".dock-menu, .dock-color-popover");
      await expect(menu).toBeVisible();
      await expect.poll(async () => {
        const bounds = await menu.boundingBox();
        return bounds && bounds.y + bounds.height <= (await dock.boundingBox())!.y;
      }).toBe(true);
      await expect(menu).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("End");
      await expect(menu.locator("button:enabled").last()).toBeFocused();
      await expect(menu.locator("button:enabled").last()).toBeInViewport({ ratio: 1 });
      if (name === "画笔颜色") {
        await page.keyboard.press("ArrowRight");
        await expect(menu.locator("button").first()).toBeFocused();
      }
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  }
  await button(page, "退出演讲模式").click();
  await expect(dock).toHaveCount(0);
});

test("演讲模式聚焦与笔迹淡出不移动控场栏，撤销按钮常驻原位", async ({ page }) => {
  const slug = await startReview(page, "frame");
  await page.goto(`/view/${slug}`);
  await button(page, "演讲模式").click();
  const laser = button(page, "激光笔");
  const spotlight = button(page, "聚焦");
  const undo = button(page, "撤销上一笔");
  await expect(undo).toBeDisabled();
  const position = await spotlight.boundingBox();
  await spotlight.click();
  await laser.click();
  await page.mouse.move(180, 180);
  await page.mouse.down();
  await page.mouse.move(480, 360, { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(240, 240);
  await expect(undo).toBeEnabled();
  await laser.click();
  await expect(undo).toBeEnabled();
  expect(await spotlight.boundingBox()).toEqual(position);
  await expect(undo).toBeDisabled({ timeout: 10000 });
  expect(await spotlight.boundingBox()).toEqual(position);
});

test("演讲模式支持聚焦叠加激光笔、画笔清屏、卡片翻页与黑屏暂停", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:500px"></div></section><section class="card" style="min-height:900px"><h2>第二张卡片</h2><div class="chart" style="width:420px;height:240px;margin-top:20px">图表区</div></section><section class="card" style="min-height:900px"><h2>第三张卡片</h2>',
  );
  // 审阅工具栏左侧复用与演讲模式一致的「‹ 01 / 03 ›」翻页与页码目录入口，且首尾圆形按钮与外胶囊四边等距同心
  const reviewCounter = page.locator(".review-toolbar .dock-counter");
  await expect(reviewCounter).toHaveText("01 / 03");
  const reviewDockBox = (await page.locator(".review-toolbar").boundingBox())!;
  const reviewFirstBox = (await page
    .locator(".review-toolbar button")
    .first()
    .boundingBox())!;
  const reviewLastBox = (await page
    .locator(".review-toolbar button")
    .last()
    .boundingBox())!;
  expect(reviewFirstBox.x - reviewDockBox.x).toBeCloseTo(
    reviewFirstBox.y - reviewDockBox.y,
    1,
  );
  expect(
    reviewDockBox.x + reviewDockBox.width - (reviewLastBox.x + reviewLastBox.width),
  ).toBeCloseTo(reviewLastBox.y - reviewDockBox.y, 1);
  await expect(button(page, "上一章节")).toBeDisabled();
  await button(page, "下一章节").click();
  await expect(reviewCounter).toHaveText("02 / 03");
  await expect(button(page, "上一章节")).toBeEnabled();
  await button(page, "上一章节").click();
  await expect(reviewCounter).toHaveText("01 / 03");

  await page.goto(`/view/${slug}`);
  const frame = page.frameLocator(".report-frame");
  await button(page, "演讲模式").click();
  await expect(page.locator(".presenter-dock")).toBeVisible();
  const presenterDockBox = (await page.locator(".presenter-dock").boundingBox())!;
  const presenterFirstBox = (await page
    .locator(".presenter-dock button")
    .first()
    .boundingBox())!;
  const presenterLastBox = (await page
    .locator(".presenter-dock button")
    .last()
    .boundingBox())!;
  expect(presenterFirstBox.x - presenterDockBox.x).toBeCloseTo(
    presenterFirstBox.y - presenterDockBox.y,
    1,
  );
  expect(
    presenterDockBox.x +
      presenterDockBox.width -
      (presenterLastBox.x + presenterLastBox.width),
  ).toBeCloseTo(presenterLastBox.y - presenterDockBox.y, 1);
  await expect(frame.locator("html")).toHaveAttribute("data-viewer-presenting", "");
  await expect(page.locator(".presenter-dock .dock-counter")).toContainText("01 /");

  // 键盘方向键按卡片平滑推进
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".presenter-dock .dock-counter")).toContainText("02 /");
  await expect
    .poll(() => frame.locator("body").evaluate(() => window.scrollY))
    .toBeGreaterThan(200);

  // 计时器常驻工具栏右侧默认显示；开启聚焦并拖选区域后，左钮再点可直接关闭，全过程主控场胶囊 0 px 跳动
  await expect(page.locator(".presenter-dock .presenter-timer")).toBeVisible();
  const dockBoxInitial = await page.locator(".presenter-dock").boundingBox();
  await button(page, "聚焦").click();
  await page.mouse.move(220, 180);
  await page.mouse.down();
  await page.mouse.move(620, 420, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".reading-spotlight")).toBeVisible();
  await expect(page.locator(".dock-menu")).toHaveCount(0);
  // 聚焦左钮再点一次即关闭，再次点击重新开启并进入激光叠加测试
  await button(page, "聚焦").click();
  await expect(page.locator(".reading-spotlight")).toHaveCount(0);
  await button(page, "聚焦").click();
  await page.mouse.move(220, 180);
  await page.mouse.down();
  await page.mouse.move(620, 420, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".reading-spotlight")).toBeVisible();
  await page.keyboard.press("l");
  const ink = page.locator("canvas.reading-pointer");
  await expect(ink).toHaveAttribute("data-mode", "laser");
  await expect(page.locator(".reading-spotlight")).toBeVisible();
  await page.mouse.move(300, 260);
  await page.mouse.down();
  await page.mouse.move(460, 300, { steps: 6 });
  await page.mouse.up();
  await expect(button(page, "撤销上一笔")).toBeEnabled();
  const dockBoxLaser = await page.locator(".presenter-dock").boundingBox();
  expect(Math.abs(dockBoxLaser!.x - dockBoxInitial!.x)).toBeLessThan(0.5);
  expect(Math.abs(dockBoxLaser!.width - dockBoxInitial!.width)).toBeLessThan(0.5);
  const yBeforeWheel = await frame.locator("body").evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 180);
  await expect
    .poll(() => frame.locator("body").evaluate(() => window.scrollY))
    .toBeGreaterThan(yBeforeWheel + 80);
  await expect(ink).toHaveAttribute("data-mode", "laser");
  await expect(page.locator(".reading-spotlight")).toBeVisible();

  // 点击折叠按钮展开演示笔 28 px 紧凑菜单选画笔（无快捷键字母、选完自动收起），再点色点换色（无灰边、选完即收起）
  await button(page, "切换演示笔").click();
  await expect(page.locator(".dock-menu")).toBeVisible();
  await expect(page.locator(".dock-menu")).toHaveCSS("border-top-width", "0px");
  await expectOptionRows(page.locator(".dock-menu button"), 28);
  await page.getByRole("menuitemradio", { name: "画笔", exact: true }).click();
  await expect(page.locator(".dock-menu")).toHaveCount(0);
  await expect(ink).toHaveAttribute("data-mode", "pen");
  await button(page, "画笔颜色").click();
  await expect(page.locator(".dock-color-popover")).toBeVisible();
  await expect(page.locator(".dock-color-popover")).toHaveCSS("border-top-width", "0px");
  await page.getByRole("menuitemradio", { name: "蓝色" }).click();
  await expect(page.locator(".dock-color-popover")).toHaveCount(0);
  const dockBoxPen = await page.locator(".presenter-dock").boundingBox();
  expect(Math.abs(dockBoxPen!.x - dockBoxInitial!.x)).toBeLessThan(0.5);
  expect(Math.abs(dockBoxPen!.width - dockBoxInitial!.width)).toBeLessThan(0.5);
  await page.mouse.move(320, 240);
  await page.mouse.down();
  await page.mouse.move(480, 280, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press("v");
  await expect(button(page, "撤销上一笔")).toBeEnabled();
  await page.keyboard.press("e");
  await expect(button(page, "撤销上一笔")).toBeDisabled();
  await page.keyboard.press("Shift+S");
  await expect(page.locator(".reading-spotlight-follow")).toBeVisible();

  // 更多菜单含黑屏与全屏（不含快捷键说明），退出为图标按钮
  await button(page, "更多演讲操作").click();
  await expect(page.getByRole("menuitem", { name: "黑屏暂停", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /快捷键/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "退出演讲模式")).toHaveText("");

  // 菜单退场期间立即按 B 也应生效，随后 Esc 逐层退出
  await page.keyboard.press("b");
  await expect(page.locator(".presenter-blackout")).toBeVisible();
  await page.keyboard.press("b");
  await expect(page.locator(".presenter-blackout")).toHaveCount(0);
  await button(page, "退出演讲模式").hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toBeHidden();
  await expect(page.locator(".reading-spotlight-follow")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".presenter-dock")).toHaveCount(0);
  await expect(frame.locator("html")).not.toHaveAttribute("data-viewer-presenting", "");
  // 右下角底栏中位「审阅」可直接打开审阅面板，顶部不再重复放审阅按钮
  await expect(frame.locator("[data-viewer-header] button[data-action='review']")).toHaveCount(0);
  await button(page, "审阅").click();
  await expect(page.locator(".review-drawer")).toBeVisible();
});

test("截图选区跟随正文坐标，允许重选、微调、取消和移除", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await startReview(
    page,
    "frame",
    `
    <div style="height:550px"></div>
    <div id="target" style="margin-left:460px;width:320px;height:160px;background:#125797"></div>
    <div style="height:980px"></div>
  `,
  );
  const frame = page.frameLocator(".report-frame");
  const target = frame.locator("#target");
  await page.locator(".review-canvas-pane").evaluate((el) => {
    el.scrollLeft = 138;
  });
  await target.evaluate((el) =>
    window.scrollTo(0, el.getBoundingClientRect().top - 320),
  );
  await button(page, "图钉").click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  const box = (await target.boundingBox())!;
  const x = Math.round(box.x),
    y = Math.round(box.y);
  const frameBox = (await page.locator(".report-frame").boundingBox())!;
  await frame.locator(".capture.on").click({
    position: { x: x + 40 - frameBox.x, y: y + 54 - frameBox.y },
  });
  const body = frame.getByPlaceholder("输入批注…");
  await body.fill("原有草稿");
  const shot = frame.getByRole("button", { name: "附上局部截图" });
  const region = frame.getByRole("group", { name: "截图选区" });
  const picker = frame.getByRole("dialog", { name: "选择截图区域" });
  const done = picker.getByRole("button", { name: "完成", exact: true });
  await shot.click();
  await expect(picker).toBeFocused();
  await expect(region).toBeHidden();
  await expect(done).toBeHidden();
  await page.mouse.click(x + 50, y + 60);
  await expect(region).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(region).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(body).toHaveValue("原有草稿");
  await expect(body).toBeFocused();
  await shot.click();
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  await drag(x, y, 12, 10);
  await expect(region).toBeHidden();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 160, y + 100);
  await expect(region).toBeVisible();
  await expect(done).toBeHidden();
  await page.mouse.up();
  await expect(done).toBeVisible();
  await frame.getByRole("button", { name: "重选", exact: true }).click();
  await expect(region).toBeHidden();
  await drag(x + 280, y + 140, -300, -150);
  await drag(x + 50, y + 60, 19, 10);
  await page.keyboard.press("ArrowRight");
  const grip = frame.locator('[data-edge="se"]');
  const handle = (await grip.boundingBox())!;
  await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, 20, 10);
  await expect
    .poll(() => region.boundingBox())
    .toEqual({ x, y, width: 320, height: 160 });
  await page.mouse.wheel(0, 240);
  await expect.poll(() => target.boundingBox()).toEqual(box);
  await page.keyboard.press("Enter");
  const preview = frame.getByAltText("截图预览");
  await expect(preview).toBeVisible();
  const metrics = await preview.evaluate(async (node: HTMLImageElement) => {
    await node.decode();
    const canvas = document.createElement("canvas");
    canvas.width = node.naturalWidth;
    canvas.height = node.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(node, 0, 0);
    const blue = [
      [6, 6],
      [314, 154],
    ].every(([x, y]) => {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return r < 40 && g > 70 && g < 110 && b > 135;
    });
    return [canvas.width, canvas.height, blue];
  });
  expect(metrics).toEqual([320, 160, true]);
  const original = await preview.getAttribute("src");
  await frame.getByRole("button", { name: "放大截图预览" }).click();
  const enlarged = frame.getByRole("dialog", { name: "截图预览" });
  await expect(enlarged).toBeVisible();
  await expect(enlarged.getByRole("img")).toHaveAttribute("src", original!);
  await page.keyboard.press("Escape");
  await expect(enlarged).toBeHidden();
  await expect(preview).toHaveAttribute("src", original!);
  await frame.getByRole("button", { name: "重新截图" }).click();
  await expect(region).toBeHidden();
  await expect(done).toBeHidden();
  await drag(x, y, 160, 80);
  await expect(region).toBeVisible();
  await frame
    .getByRole("dialog", { name: "选择截图区域" })
    .getByText("取消")
    .click();
  await expect(preview).toHaveAttribute("src", original!);
  await frame.getByRole("button", { name: "移除局部截图" }).click();
  await expect(shot).toBeVisible();
  await expect(preview).toBeHidden();
  await expect(body).toHaveValue("原有草稿");
});

test("局部截图、重标撤销、筛选、暂不调整与草稿恢复", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await startReview(
    page,
    "frame",
    '<div style="height:660px;background:#e9f3ff;padding:120px">文中定位</div>',
  );
  const frame = page.frameLocator(".report-frame");
  await button(page, "图钉").click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  await frame.locator(".capture.on").click({ position: { x: 220, y: 240 } });
  await frame.getByRole("button", { name: "附上局部截图" }).click();
  await page.mouse.move(120, 140);
  await page.mouse.down();
  await page.mouse.move(440, 320, { steps: 4 });
  await page.mouse.up();
  await frame.getByRole("button", { name: "完成", exact: true }).click();
  await expect(
    frame.getByRole("button", { name: "移除局部截图" }),
  ).toBeVisible();
  await frame.getByPlaceholder("输入批注…").fill("检查图示");
  await frame.getByRole("button", { name: "保存", exact: true }).click();
  await page.getByText(/局部截图 · v/).click();
  await expect(page.getByAltText("标注时的局部截图")).toBeVisible();
  await button(page, "放大局部截图").click();
  await expect(page.getByAltText("局部截图大图")).toBeVisible();
  await button(page, "对照原文").click();
  await expect(page.getByAltText("对照截图")).toBeVisible();
  await button(page, "放大对照截图").click();
  await button(page, "查看原文").click();
  await expect(page.getByAltText("对照截图")).toHaveCount(0);
  await expect(page.getByAltText("局部截图大图")).toHaveCount(0);
  await button(page, "放大局部截图").click();
  await page.keyboard.press("Escape");
  await expect(page.getByAltText("局部截图大图")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .getByAltText("标注时的局部截图")
        .evaluate((el) => (el as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(200);
  await button(page, "更多标注操作").click();
  const toolsMenu = page.getByRole("menu");
  await expect(toolsMenu).toBeInViewport({ ratio: 1 });
  await expect(toolsMenu.getByRole("menuitem").first()).toBeFocused();
  await expectOptionRows(toolsMenu.getByRole("menuitem"), 28);
  await page.keyboard.press("Escape");
  await expect(button(page, "更多标注操作")).toBeFocused();
  await page.reload();
  await expect(page.getByText(/局部截图 · v/)).toBeVisible();
  const more = button(page, "批注 #1 更多操作");
  await more.click();
  const actions = page.getByRole("menuitem");
  const normal = actions.filter({ hasNotText: "删除" });
  const muted = await page
    .locator("html")
    .evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--icon-muted").trim(),
    );
  const expected = await page.evaluate((c) => {
    const el = document.createElement("span");
    el.style.color = c;
    document.body.append(el);
    const rgb = getComputedStyle(el).color;
    el.remove();
    return rgb;
  }, muted);
  for (const row of await normal.all()) {
    await row.hover();
    await expect(row.locator("svg")).toHaveCSS("color", expected);
    await expect(row.locator("svg")).toHaveCSS("width", "14px");
  }
  const danger = page.getByRole("menuitem", { name: "删除批注" });
  await expect(danger.locator("svg")).toHaveCSS(
    "color",
    await danger.evaluate((el) => getComputedStyle(el).color),
  );
  await page.getByRole("menuitem", { name: "重新标定" }).click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  await page.mouse.move(230, 200);
  await page.mouse.down();
  await page.mouse.move(420, 310, { steps: 8 });
  await page.mouse.up();
  const undo = page
    .locator("[data-sonner-toast] button")
    .filter({ hasText: "撤销" })
    .first();
  await expect(page.locator(".review-item-card")).toContainText("方框");
  await expect(page.getByText(/局部截图 · v/)).toBeVisible();
  await undo.click();
  await expect(page.locator(".review-item-card")).toContainText("图钉");
  await button(page, "章节 / 整篇").click();
  await page.getByPlaceholder("输入批注…").fill("另一条");
  await button(page, "保存").click();
  await button(page, "更多审阅操作").click();
  await expect(page.getByRole("menuitem", { name: "复制为 AI 提示" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "审阅设置" })).toBeVisible();
  const segment = (await page.locator(".review-segment").boundingBox())!;
  const left = (await button(page, "返回审阅列表").boundingBox())!;
  const right = (await button(page, "关闭审阅面板").boundingBox())!;
  expect([left.x, right.x + right.width]).toEqual([
    segment.x,
    segment.x + segment.width,
  ]);
  await page.keyboard.press("Escape");
  await button(page, "筛选与排序").click();
  const position = page.locator(".review-navigation [aria-live]");
  const current = page.locator(
    ".review-item-card[aria-current=true] .review-pin-dot",
  );
  await expect(current).toHaveText("#2");
  await button(page, "创建顺序").click();
  await expect(position).toHaveText("2 / 2");
  await expect(current).toHaveText("#2");
  await button(page, "正文顺序").click();
  await expect(position).toHaveText("1 / 2");
  await expect(current).toHaveText("#2");
  await page.getByLabel("搜索批注").fill("图示");
  await expect(page.locator(".review-item-card")).toHaveCount(1);
  await button(page, "清除").click();
  await button(page, "筛选与排序").click();
  await button(page, "下一条批注").click();
  await expect(page.locator(".review-item-card[data-active=true]")).toHaveCount(
    1,
  );
  await more.click();
  await page.getByRole("menuitem", { name: "暂不调整" }).click();
  await expect(button(page, "暂不调整 1")).toBeVisible();
  await expect(button(page, "已解决 0")).toBeVisible();
  await undo.click();
  await expect(button(page, "待处理 2")).toBeVisible();
  await button(page, "回复").click();
  await page.getByPlaceholder("输入回复…").fill("未发送的回复");
  await page.reload();
  await expect(page.getByPlaceholder("输入回复…")).toHaveValue("未发送的回复");
});

test("同项目导航只列出当前入口能访问的同标签汇报", async ({
  page,
  browser,
}) => {
  const origin = new URL(page.url()).origin;
  const slugs: string[] = [];
  for (const title of ["起始汇报", "进展汇报", "内部汇报", "其他项目"]) {
    const upload = await page.request.post("/api/reports", {
      headers: { ...{ Origin: origin }, "Idempotency-Key": crypto.randomUUID() },
      multipart: {
        title,
        tag: title === "其他项目" ? "另一个项目" : "导航验证",
        date: "2026-12-25",
        displayMode: "frame",
        file: {
          name: "report.html",
          mimeType: "text/html",
          buffer: Buffer.from("<html><body><h2>导航测试</h2></body></html>"),
        },
      },
    });
    expect(upload.status()).toBe(200);
    slugs.push((await upload.json()).slug);
  }
  const slug = slugs[0]!;
  await page.goto(`/view/${slug}`);
  await button(page, "阅读目录").click();
  await button(page, "同标签").click();
  await expect(page.locator(".reading-list a")).toHaveCount(3);
  await expectOptionRows(page.locator(".reading-list a"), 28);
  const board = await createShareBoard(
    userId,
    "导航验证",
    null,
    null,
    null,
    slug,
  );
  await setBoardMembership(userId, board.id, slugs[1]!, true);
  await setBoardMembership(userId, board.id, slugs[3]!, true);
  const publicBoard = await findPublicShareBoard(board.token!);
  const id = publicBoard!.items.find((item) => item.slug === slug)!.id;
  const share = await createReportShare({
    userEmail: email,
    userId,
    slug,
    passwordProtected: false,
  });
  const visitor = await browser.newContext();
  try {
    const tab = await visitor.newPage();
    await checkFirstLayout(tab, origin + "/board/" + board.token, "h1");
    await checkFirstLayout(tab, `${origin}/board/${board.token}/item/${id}`, ".report-frame");
    await button(tab, "阅读目录").click();
    await button(tab, "同标签").click();
    await expect(tab.locator(".reading-list a")).toHaveCount(2);
    await expect(tab.locator(".reading-list")).not.toContainText("内部汇报");
    await tab
      .locator(".reading-list a")
      .filter({ hasText: "进展汇报" })
      .click();
    await expect(tab).not.toHaveURL(
      `${origin}/board/${board.token}/item/${id}`,
    );
    await checkFirstLayout(tab, `${origin}/share/${share.token}`, ".report-frame");
    await button(tab, "阅读目录").click();
    await expect(button(tab, "同标签")).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});

async function copyAnnotationLink(page: Page, number: number) {
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value;
        },
      },
    }),
  );
  await button(page, `批注 #${number} 更多操作`).click();
  await page.getByRole("menuitem", { name: "复制批注链接" }).click();
  const direct = await page.locator("body").getAttribute("data-copied");
  expect(direct).toContain("ri=");
  return direct!;
}

test("分页、展开项与返回点联动，切页后不显示其他页标记", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await startReview(
    page,
    "frame",
    `
    <div class="pages">
      <button onclick="document.getElementById('p').textContent='1 / 2'">上页</button>
      <span id="p">1 / 2</span>
      <button onclick="document.getElementById('p').textContent='2 / 2'">下页</button>
    </div>
    <details><summary>数据明细</summary><div style="height:260px">柱形图</div></details>
    <div style="height:1400px"></div>`,
  );
  const frame = page.frameLocator(".report-frame");
  await button(page, "选择").click();
  await frame.locator("summary").click();
  await button(page, "图钉").click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  const box = (await frame.locator("details div").boundingBox())!;
  await page.mouse.click(box.x + 175, box.y + 110);
  await frame.getByPlaceholder("输入批注…").fill("核对标注");
  await frame.getByRole("button", { name: "保存", exact: true }).click();
  const note = page.getByText("核对标注", { exact: true });
  await expect(note).toBeVisible();
  await button(page, "选择").click();
  await frame.locator("summary").click();
  await frame.getByRole("button", { name: "下页" }).click();
  await expect(frame.locator(".badge")).toHaveCount(0);
  await note.click();
  await expect(frame.locator("#p")).toHaveText("1 / 2");
  await expect(frame.locator("details div")).toBeVisible();
  await button(page, "审阅目录").click();
  await page.getByRole("menuitem", { name: "返回刚才的位置" }).click();
  await expect(frame.locator("#p")).toHaveText("2 / 2");
  await expect(frame.locator("details div")).toBeHidden();
  // 新文档初始折叠，直达链接须等批注数据和沙箱都就绪后再定位。
  await page.evaluate(() => { history.replaceState(history.state, "", "#find=local-only"); });
  const direct = await copyAnnotationLink(page, 1);
  expect(new URL(direct).hash).toBe("");
  await page.goto(direct);
  await expect(note).toBeVisible();
  await expect(frame.locator("details div")).toBeInViewport();
});

test("首次选中、筛选、翻页、解决与直达链接始终对应同一条批注", async ({
  page,
}) => {
  await startReview(page, "bare");
  const cards = page.locator(".review-item-card");
  const current = cards.and(page.locator("[aria-current=true]"));
  const counter = page.locator(".review-navigation [aria-live]");
  async function check(position: string, pin: number) {
    await expect(counter).toHaveText(position);
    await expect(current.locator(".review-pin-dot")).toHaveText("#" + pin);
  }
  for (const body of ["甲意见", "乙意见", "丙意见"]) {
    if (body !== "甲意见") await button(page, "添加整篇批注").click();
    await page.getByPlaceholder("输入批注…").fill(body);
    await button(page, "保存").click();
    await expect(cards.getByText(body, { exact: true })).toBeVisible();
  }
  await page.reload();
  await check("1 / 3", 1);
  const next = button(page, "下一条批注");
  await next.click();
  await check("2 / 3", 2);
  await page.keyboard.press("]");
  await check("3 / 3", 3);
  await next.click();
  await check("1 / 3", 1);
  await page.keyboard.press("[");
  await check("3 / 3", 3);
  await button(page, "筛选与排序").click();
  const search = page.getByLabel("搜索批注");
  await search.fill("乙");
  await check("1 / 1", 2);
  await expect(next).toBeDisabled();
  await search.fill("不存在");
  await expect(counter).toHaveText("0 条");
  await expect(current).toHaveCount(0);
  await expect(next).toBeDisabled();
  await button(page, "清除").click();
  await check("1 / 3", 1);
  await button(page, "筛选与排序").click();
  await next.click();
  await check("2 / 3", 2);

  const direct = await copyAnnotationLink(page, 2);
  await page.keyboard.press("Escape");
  await current.getByRole("button", { name: "标记解决" }).click();
  await check("2 / 2", 3);
  await button(page, "已解决 1").click();
  await check("1 / 1", 2);
  await button(page, "批注 #2 更多操作").click();
  await page.getByRole("menuitem", { name: "变更记录" }).click();
  await expect(page.getByRole("dialog")).toContainText("标记解决");
  await page.keyboard.press("Escape");
  await button(page, "待处理 2").click();
  await check("1 / 2", 1);
  await button(page, "更多审阅操作").click();
  await page.getByRole("menuitem", { name: "复制为 AI 提示" }).click();
  const md = await page.locator("body").getAttribute("data-copied");
  expect(md).toContain("甲意见");
  expect(md).toContain("丙意见");
  expect(md).not.toContain("乙意见");
  await page.goto(direct);
  await check("2 / 3", 2);
  await button(page, "筛选与排序").click();
  const toggle = page.getByRole("switch", { name: "连续审阅" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await button(page, "筛选与排序").click();
  await next.click();
  await check("3 / 3", 3);
  await current.getByRole("button", { name: "标记解决" }).click();
  await expect(button(page, "已解决 2")).toBeVisible();
  await check("3 / 3", 3);
});

test("隐藏已有标注后，草稿仍可编辑，默认选中不会改动原图钉", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await startReview(page, "frame", '<div style="height:500px"></div>');
  const frame = page.frameLocator(".report-frame");
  const badge = frame.locator(".badge");
  const more = button(page, "更多标注操作");
  await more.click();
  await page.getByRole("menuitem", { name: "隐藏页面标注" }).click();
  await button(page, "图钉").click();
  await expect(frame.locator(".capture.on")).toBeVisible();
  await frame.locator(".capture.on").click({ position: { x: 400, y: 260 } });
  await frame.getByPlaceholder("输入批注…").fill("图钉意见");
  await frame.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.locator(".review-item-card")).toContainText("图钉意见");
  await expect(badge).toHaveCount(0);
  await page.reload();
  await expect(frame.locator(".badge.active")).toHaveText("1");
  const color = await badge.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "PATCH" && req.url().includes("/api/reviews/"))
      writes.push(req.url());
  });
  await button(page, "选择标注颜色").click();
  await page.getByRole("menuitemradio", { name: "橙色" }).click();
  await expect(page.getByRole("menu", { name: "标注颜色" })).toBeHidden();
  await expect(badge).toHaveCSS("background-color", color);
  await page.reload();
  await expect(frame.locator(".badge.active")).toHaveText("1");
  expect(writes).toEqual([]);
  await expect(badge).toHaveCSS("background-color", color);
});

test("回复失败保留内容，重试只发一次，搜索可查看折叠的回复", async ({
  page,
}) => {
  await startReview(page, "bare");
  const card = page.locator(".review-item-card");
  await page.getByPlaceholder("输入批注…").fill("讨论事项");
  await button(page, "保存").click();
  await expect(card).toContainText("讨论事项");
  await page.route(
    "**/api/reviews/*/items/*/replies",
    (route) => route.fulfill({ status: 503, json: { error: "服务暂不可用" } }),
    { times: 1 },
  );
  const editor = page.getByPlaceholder("输入回复…");
  for (const text of ["首次回复", "补充说明", "最后确认"]) {
    await button(page, "回复").click();
    await editor.fill(text);
    await button(page, "发送").click();
    if (text === "首次回复") {
      await expect(button(page, "重试")).toBeVisible();
      await expect(editor).toHaveValue(text);
      await button(page, "重试").click();
    }
    await expect(editor).toHaveCount(0);
    await expect(card.getByText(text, { exact: true })).toHaveCount(1);
  }
  await expect(card.locator(".review-reply-row")).toHaveCount(1);
  await button(page, "查看全部 3 条回复").click();
  await expect(card.locator(".review-reply-row")).toHaveCount(3);
  await button(page, "收起回复").click();
  await button(page, "添加整篇批注").click();
  await page.getByPlaceholder("输入批注…").fill("其他事项");
  await button(page, "保存").click();
  await button(page, "筛选与排序").click();
  await page.getByLabel("搜索批注").fill("首次回复");
  await expect(card).toHaveCount(1);
  await expect(card.getByText("首次回复", { exact: true })).toBeVisible();
  await expect(card).toHaveAttribute("aria-current", "true");
});

test("滚轮按光标所在层级滚动，菜单、侧栏和正文不串滚或回弹", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1720, height: 760 });
  await startReview(page, "frame", '<div style="height:2600px">长正文</div>');
  const report = page.frameLocator(".report-frame").locator("body");
  const drawer = page.locator(".review-drawer-body");
  const head = page.locator(".review-drawer-head");
  const foot = page.locator(".review-drawer-foot");
  const menu = page.locator(".action-menu");
  const top = () => drawer.evaluate((el) => el.scrollTop);
  const reportY = () => report.evaluate(() => window.scrollY);
  const menuTop = () => menu.evaluate((el) => el.scrollTop);
  const more = button(page, "批注 #1 更多操作");
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none");
  await expect(drawer).toHaveCSS("overscroll-behavior-y", "none");
  for (let n = 1; n <= 5; n++) {
    await button(page, "章节 / 整篇").click();
    await page.getByPlaceholder("输入批注…").fill("检查滚动" + n);
    await button(page, "保存").click();
    await expect(page.locator(".review-item-card")).toHaveCount(n);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await drawer.evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.mouse.move(360, 340);
  await page.mouse.wheel(0, 320);
  await expect.poll(reportY).toBeGreaterThan(0);
  const initial = await reportY();
  await more.click();
  await expect(menu).toHaveCSS("overscroll-behavior-y", "none");
  await expect
    .poll(() => menu.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBe(0);
  const before = await top();
  await menu.hover();
  await page.mouse.wheel(0, 300);
  await page.mouse.wheel(0, -300);
  await expect(menu).toBeVisible();
  expect(await top()).toBe(before);
  await head.hover();
  await page.mouse.wheel(0, 110);
  await expect.poll(top).toBeGreaterThan(before);
  await expect(menu).toBeHidden();
  await foot.hover();
  await page.mouse.wheel(0, -500);
  await expect.poll(top).toBe(0);
  await drawer.hover({ position: { x: 5, y: 140 } });
  await page.mouse.wheel(0, 3000);
  const end = await drawer.evaluate((el) => el.scrollHeight - el.clientHeight);
  await expect.poll(top).toBe(end);
  await page.mouse.wheel(0, 400);
  expect(await top()).toBe(end);
  expect(await reportY()).toBe(initial);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.setViewportSize({ width: 1360, height: 336 });
  await more.evaluate((el) =>
    el.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await more.click();
  await expect(menu).toBeVisible();
  const max = await menu.evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(max).toBeGreaterThan(0);
  const sidebarTop = await top();
  await menu.hover();
  await page.mouse.wheel(0, 500);
  await expect.poll(menuTop).toBe(max);
  await page.mouse.wheel(0, 120);
  await page.mouse.wheel(0, -500);
  await expect.poll(menuTop).toBe(0);
  await page.mouse.wheel(0, -120);
  await expect(menu).toBeVisible();
  expect(await top()).toBe(sidebarTop);
  expect(await reportY()).toBe(initial);
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
});

test("分享弹窗中的列表和下拉框到达边界时不移动外层", async ({ page }) => {
  await startReview(page, "frame");
  await page.goto("/home");
  await page.setViewportSize({ width: 1280, height: 438 });
  await button(page, "分享 审阅验收").click();
  const modal = page.locator(".security-modal-body");
  await expect(modal).toBeVisible();
  await expect(modal).toHaveCSS("overscroll-behavior-y", "none");
  const pageY = await page.evaluate(() => window.scrollY);
  for (const name of ["分享面板", "分享链接"]) {
    await page.getByRole("tab", { name }).click();
    const panel = page.getByRole("tabpanel", { name });
    const list = panel.locator(".overflow-y-auto");
    await list.hover();
    const y = await modal.evaluate((el) => el.scrollTop);
    expect(y).toBeGreaterThan(0);
    await page.mouse.wheel(0, -430);
    await expect(list).toHaveCSS("overscroll-behavior-y", "none");
    expect(await modal.evaluate((el) => el.scrollTop)).toBe(y);
    if (name === "分享面板") continue;
    const combo = panel.getByRole("combobox").first();
    await combo.click();
    const options = page.getByRole("listbox");
    await options.hover();
    const origin = await modal.evaluate((el) => el.scrollTop);
    await page.mouse.wheel(0, 360);
    await page.keyboard.press("Escape");
    await expect(options).toBeHidden();
    await expect(modal).toBeVisible();
    expect(await modal.evaluate((el) => el.scrollTop)).toBe(origin);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
  }
});

test("连续返回、临时聚焦和分享位置不改变访问权限", async ({
  page,
  browser,
}) => {
  const slug = await startReview(
    page,
    "frame",
    '<div style="height:1350px"></div><h2>定位二</h2><div style="height:1340px"></div><h2>定位三</h2><div style="height:1400px"></div>',
  );
  await createReportShare({
    userEmail: email,
    userId,
    slug,
    passwordProtected: false,
  });
  await page.goto("/view/" + slug);
  const tools = button(page, "阅读目录");
  const y = (p: Page) =>
    p
      .frameLocator(".report-frame")
      .locator("body")
      .evaluate(() => window.scrollY);
  for (const title of ["定位二", "定位三"]) {
    await tools.click();
    await page
      .locator(".reading-list button")
      .filter({ hasText: title })
      .click();
    await expect
      .poll(() => y(page))
      .toBeGreaterThan(title === "定位二" ? 1300 : 2600);
    await expect.poll(() => page.frameLocator(".report-frame").getByText(title, { exact: true })
      .evaluate((heading) => Math.round(heading.getBoundingClientRect().top))).toBeCloseTo(28, -1);
  }
  const back = button(page, "返回刚才的位置");
  await back.click();
  await expect.poll(() => y(page)).toBeLessThan(1600);
  expect(await y(page)).toBeGreaterThan(1300);
  await button(page, "演讲模式").click();
  await button(page, "聚焦").click();
  await page.mouse.move(620, 400);
  await page.mouse.down();
  await page.mouse.move(170, 160);
  await page.mouse.up();
  await expect(page.locator(".reading-spotlight")).toHaveCSS("width", "450px");
  await button(page, "退出演讲模式").click();
  await expect(page.locator(".reading-pointer")).toHaveCount(0);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          document.body.dataset.link = text;
        },
      },
    }),
  );
  await tools.click();
  await button(page, "分享当前位置").click();
  const dialog = page.getByRole("dialog", { name: "分享当前位置" });
  await dialog.getByRole("button", { name: "复制链接" }).first().click();
  const link = await page.locator("body").getAttribute("data-link");
  expect(link).toContain("/share/");
  expect(link).toContain("?at=");
  await page.keyboard.press("Escape");
  await back.click();
  await expect.poll(() => y(page)).toBe(0);
  await expect(back).toHaveCount(0);
  const visitor = await browser.newContext();
  try {
    const tab = await visitor.newPage();
    await tab.goto(link!);
    await expect.poll(() => y(tab)).toBeGreaterThan(1300);
    const regular = new URL(link!);
    regular.search = "";
    await tab.goto(regular.href);
    await button(tab, "阅读目录").click();
    await expect(button(tab, "继续上次阅读")).toHaveCount(0);
    await tab.keyboard.press("Escape");
    await tab.frameLocator(".report-frame").locator("body").evaluate(() => window.scrollTo(0, 920));
    await expect.poll(() => tab.evaluate(() =>
      Object.keys(localStorage).some((key) => key.startsWith("workspace:v1:reading:guest:") &&
        JSON.parse(localStorage[key]).y === 920),
    )).toBe(true);
    await tab.goto(link!);
    await expect.poll(() => y(tab)).toBeGreaterThan(1300);
    await tab.goto(regular.href);
    await expect.poll(() => y(tab)).toBe(0);
    await continueReading(tab);
    await expect.poll(() => y(tab)).toBe(920);
    expect(
      (
        await tab.request.get(new URL("/api/reports/search?q=test", link!).href)
      ).status(),
    ).toBe(401);
  } finally {
    await visitor.close();
  }
});

test("正文检索排除脚本并定位折叠区中的跨标签原文", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<script>const value="OnlyInScript"</script><div style="height:1600px"></div><details><summary>详情</summary><p>只在正文中的<strong>Needle</strong>检索词</p></details><div style="height:1300px"></div>',
  );
  await page.goto("/home");
  const search = page.getByRole("textbox", { name: "搜索汇报" });
  await search.fill("OnlyInScript");
  await expect(page.getByText("没有找到匹配的汇报")).toBeVisible();
  await search.fill("正文中的needle");
  const hit = page.locator('a[href^="/view/' + slug + '#find="]');
  await expect(hit).toContainText("Needle");
  await hit.click();
  const body = page.frameLocator(".report-frame").locator("body");
  await expect(body.locator("strong")).toBeInViewport();
  await expect
    .poll(() => body.evaluate(() => window.scrollY))
    .toBeGreaterThan(1000);
});

test("预览切换、常用汇报及第三处正文命中", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    '<p>甲海棠树</p><p style="margin-top:1400px">乙海棠树</p><p id="end" style="margin-top:1400px">丙海棠树</p>',
  );
  await page.goto("/home");
  const card = page.locator('[data-report-slug="' + slug + '"]');
  await card.hover();
  await page.keyboard.press("Space");
  await expect(page.getByTitle("快速预览")).toBeVisible();
  await page.keyboard.press("Escape");
  const search = page.getByRole("textbox", { name: "搜索汇报" });
  await search.fill("海棠树");
  await card.getByRole("button", { name: "更多命中片段" }).click();
  await page.getByRole("dialog").getByRole("link").nth(2).click();
  await expect(
    page.frameLocator(".report-frame").locator("#end"),
  ).toBeInViewport();
  await page.goto("/home");
  await search.fill("");
  await search.click();
  await page
    .getByRole("button", { name: /^设为常用 / })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "常用" })).toBeVisible();
  const pins = page.getByRole("region", { name: "常用与最近访问" });
  await pins.getByRole("link").first().press("Escape");
  await expect(pins).toBeHidden();
  await expect(search).toBeFocused();
  await search.click();
  await page.setViewportSize({ width: 390, height: 230 });
  await expect(page.getByRole("button", { name: /^取消常用 / }).first()).toBeInViewport({ ratio: 1 });
  const wheelForwarded = () =>
    search.evaluate(
      (node) =>
        !node.dispatchEvent(
          new WheelEvent("wheel", {
            deltaY: 80,
            bubbles: true,
            cancelable: true,
          }),
        ),
    );
  expect(await wheelForwarded()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "常用" })).toBeHidden();
  expect(await wheelForwarded()).toBe(false);
});

// 先取得服务端快照，再主动释放响应，稳定覆盖操作交错和请求被取消两种情况。
async function holdReviewDetail(page: Page) {
  const captured = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  await page.route(/\/api\/reviews\/[^/]+$/, async (route) => {
    const response = await route.fetch();
    captured.resolve();
    await release.promise;
    await route.fulfill({ response });
    await (await route.request().response())?.finished();
    finished.resolve();
  }, { times: 1 });
  return {
    captured: captured.promise,
    async release() {
      release.resolve();
      await finished.promise;
      await page.evaluate(() => new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ));
    },
  };
}

test("旧审阅详情迟到不会覆盖新建审阅和输入", async ({ page }) => {
  await startReview(page, "bare");
  const input = page.getByPlaceholder("输入批注…");
  await input.fill("原记录");
  await button(page, "保存").click();
  await expect(page.locator(".review-item-card")).toContainText("原记录");
  await button(page, "返回审阅列表").click();
  const old = await holdReviewDetail(page);
  await page.getByRole("button", { name: /第一轮/ }).first().click();
  await old.captured;
  await button(page, "新建审阅").click();
  await page.locator("#review-create-title").fill("新记录");
  await button(page, "开始审阅").click();
  await input.fill("未提交的新草稿");
  await old.release();
  await expect(input).toHaveValue("未提交的新草稿");
  await expect(page).not.toHaveURL(/[?&]r=/);
});

test("窗口重新聚焦的旧快照不会撤回已保存的解决状态", async ({ page }) => {
  await startReview(page, "bare");
  await page.getByPlaceholder("输入批注…").fill("重新聚焦");
  await button(page, "保存").click();
  await expect(page.locator(".review-item-card")).toContainText("重新聚焦");
  const old = await holdReviewDetail(page);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await old.captured;
  await button(page, "标记解决").click();
  await expect(button(page, "已解决 1")).toBeVisible();
  await old.release();
  await expect(button(page, "已解决 1")).toBeVisible();
  await button(page, "已解决 1").click();
  await expect(page.locator(".review-item-card")).toContainText("重新聚焦");
});

test("汇总待处理保留来源并可撤销解决", async ({ page }) => {
  const slug = await startReview(page, "bare");
  await page.getByPlaceholder("输入批注…").fill("汇总入口测试");
  await button(page, "保存").click();
  await expect(page.locator(".review-item-card")).toContainText("汇总入口测试");
  await page.goto("/view/" + slug + "?reviews=1");
  await page
    .getByRole("button", { name: /全部待处理/ })
    .first()
    .click();
  const current = page.locator('.review-item-card[aria-current="true"]');
  await expect(current).toContainText("第一轮");
  await button(page, "搜索待处理批注").click();
  await page.getByLabel("搜索待处理", { exact: true }).fill("汇总入口");
  await current.getByRole("button", { name: /第一轮/ }).click();
  await button(page, "返回待处理清单").click();
  await expect(page.getByLabel("搜索待处理", { exact: true })).toHaveValue(
    "汇总入口",
  );
  await page.getByLabel("搜索待处理", { exact: true }).clear();
  await button(page, "标记解决").click();
  await expect(page.getByText("暂无待处理批注", { exact: true })).toBeVisible();
  await button(page, "撤销").click();
  await expect(current).toContainText("汇总入口测试");
});

test("跨页查找展开正文，返回工作台恢复组合检索", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    `<div style="height:1300px"></div>
 <article class="hit" id="entry"><details><summary>明细</summary><p>跨页测试</p></details></article>
 <div class="pages"><button>上一页</button><span id="pg">1 / 2</span>
 <button onclick="document.getElementById('pg').textContent='2 / 2';document.getElementById('entry').hidden=false">下一页</button></div>
 <script>document.getElementById("entry").hidden=true</script><div style="height:900px"></div>`,
  );
  await page.goto("/home");
  const search = page.getByRole("textbox", { name: "搜索汇报" });
  await search.fill("12月25日 跨页测试");
  await page.locator('a[href^="/view/' + slug + '#find="]').click();
  const frame = page.frameLocator(".report-frame");
  await expect(frame.locator("#entry p")).toBeInViewport();
  await expect(frame.locator("#pg")).toHaveText("2 / 2");
  await page.goBack();
  await expect(search).toHaveValue("12月25日 跨页测试");
});

test("分享列表加载失败可重试，批量加入有无效项时不部分写入", async ({
  page,
}) => {
  const slug = await startReview(page, "frame");
  const board = await createShareBoard(userId, "批量验收", null, null, null);
  const add = (slugs: string[]) =>
    page.request.post("/api/share-boards/" + board.id + "/items", {
      headers: { Origin: new URL(page.url()).origin },
      data: { slugs },
    });
  expect((await add([slug, "r_00000000"])).ok()).toBe(false);
  const count = async () =>
    Number(
      (
        await db.query(
          "SELECT count(*) FROM share_board_items WHERE board_id=$1",
          [board.id],
        )
      ).rows[0].count,
    );
  expect(await count()).toBe(0);
  const result = await add([slug, slug]);
  expect(result.ok()).toBe(true);
  expect(await count()).toBe(1);
  await page.goto("/home");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const gate = Promise.withResolvers<void>();
  await page.route(
    "**/api/reports/*/boards",
    async (route) => {
      await gate.promise;
      await route.fulfill({ status: 503, json: {} });
    },
    { times: 1 },
  );
  await button(page, "分享 审阅验收").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("加载中…").first()).toBeVisible();
  const check = await trackBounds(dialog);
  gate.resolve();
  await button(page, "重试").click();
  await expect(
    page.getByRole("dialog").getByText("批量验收", { exact: true }),
  ).toBeVisible();
  await check();
});

test("新建汇报刷新保留字段，确认放弃后清空", async ({ page }) => {
  await page.goto("/new-report");
  const title = page.locator("#np-title");
  await title.fill("未提交草稿");
  await page.reload();
  await expect(title).toHaveValue("未提交草稿");
  await page.getByRole("link", { name: "取消" }).click();
  await button(page, "放弃修改").click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/new-report");
  await expect(title).toHaveValue("");
});

test("灰画布次操作共用轻按钮，窄屏保留成对布局", async ({ page }) => {
  const look = (control: Locator) =>
    control.evaluate((el) => {
      const s = getComputedStyle(el);
      return [
        s.backgroundColor,
        s.border,
        s.color,
        s.fontSize,
        s.fontWeight,
        s.lineHeight,
        s.height,
        s.borderRadius,
      ];
    });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const guide = page.getByRole("link", { name: "制作指南" });
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(guide).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  const rest = await look(guide);
  await guide.hover();
  await expect(guide).toHaveCSS("background-color", "rgb(229, 229, 234)");
  const hover = await look(guide);
  await page.goto("/new-report");
  const cancel = page.getByRole("link", { name: "取消" });
  const submit = button(page, "创建汇报");
  await page.mouse.move(0, 0);
  await expect.poll(() => look(cancel)).toEqual(rest);
  await cancel.hover();
  await expect.poll(() => look(cancel)).toEqual(hover);
  for (const width of [320, 375, 480, 481, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    const a = await cancel.boundingBox();
    const b = await submit.boundingBox();
    expect(a!.y).toEqual(b!.y);
    expect(a!.width).toEqual(b!.width);
    expect(b!.x + b!.width).toBeLessThanOrEqual(width);
  }
});

test("分享页签键盘切换与放弃确认只操作当前层并还原输入焦点", async ({ page }) => {
  await startReview(page, "frame");
  await page.goto("/home");
  await page.setViewportSize({width: 390, height: 350});
  const open = button(page, "分享 审阅验收");
  await open.press("Enter");
  const boards = page.getByRole("tab", { name: "分享面板" });
  const links = page.getByRole("tab", { name: "分享链接" });
  await boards.press("ArrowRight");
  await expect(links).toBeFocused();
  await expect(links).toHaveAttribute("aria-selected", "true");
  await links.press("Home");
  await expect(boards).toBeFocused();
  await page.keyboard.press("Tab");
  const input = page.getByPlaceholder("课题组周会");
  await expect(input).toBeFocused();
  await input.fill("保留输入");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await expect(input).toHaveValue("保留输入");
  await expect(button(page, "新建并加入")).toBeEnabled();
  await input.press("Escape");
  const resume = button(page, "继续修改");
  await expect(resume).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("保留输入");
  await input.press("Escape");
  await button(page, "放弃").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(open).toBeFocused();
});

test("审阅目录长列表可滚动，改变窗口宽度后菜单和工具仍可达", async ({ page }) => {
  const chapters = Array.from({ length: 36 }, (_, i) => `<h2>定位章节 ${i + 1}</h2>`).join("");
  await startReview(page, "frame", chapters);
  await button(page, "收折审阅面板").click();
  const trigger = button(page, "审阅目录");
  await trigger.click();
  const menu = page.getByRole("menu", { name: "审阅目录" });
  const list = menu.locator(".reading-list");
  await list.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await trigger.hover();
  await page.mouse.wheel(0, -900);
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBe(0);
  await page.setViewportSize({width: 510, height: 300});
  await expect(menu).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("End");
  await expect(list.getByRole("menuitem").last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  const toolbar = page.locator(".review-toolbar");
  for (const width of [320, 510, 540, 600, 900]) {
    await page.setViewportSize({ width, height: 320 });
    await expect(toolbar).toBeInViewport({ratio: 1});
    await expect(toolbar.locator("button").last()).toBeInViewport({ratio:1});
    await expect(toolbar.locator("button").first()).toBeInViewport({ratio:1});
  }
});

test("分享草稿关闭保护，链接操作分层退出并只在确认后提交", async ({ page }) => {
  const slug = await startReview(page, "frame");
  await createReportShare({
    userEmail: email,
    userId,
    slug,
    passwordProtected: false,
  });
  await page.goto("/home");
  await page
    .locator(`[data-report-slug="${slug}"]`)
    .getByRole("button", { name: "分享 审阅验收" })
    .click();
  const name = page.getByPlaceholder("课题组周会");
  await name.fill("演示专用");
  await name.press("Escape");
  await button(page, "继续修改").click();
  await expect(name).toHaveValue("演示专用");
  await name.clear();
  await page.getByRole("tab", { name: "分享链接" }).click();
  await button(page, "编辑链接备注").click();
  const note = page.getByLabel("链接备注", { exact: true });
  await note.fill("组内核对");
  await page.getByRole("tab", { name: "分享面板" }).click();
  await page.getByRole("tab", { name: "分享链接" }).click();
  await expect(note).toHaveValue("组内核对");
  await note.press("Escape");
  await button(page, "继续修改").click();
  await expect(note).toHaveValue("组内核对");
  await button(page, "取消备注").press("Enter");
  await expect(button(page, "编辑链接备注")).toBeFocused();
  const more = button(page, "更多链接操作");
  const changes: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/shares/") && request.method() !== "GET")
      changes.push(request.method());
  });
  await more.click();
  await expect(page.getByRole("menuitem", { name: "访客预览" })).toBeVisible();
  await expectOptionRows(page.getByRole("menuitem"), 32);
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await more.click();
  await page.getByRole("menuitem", { name: "撤销链接" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "撤销链接？" });
  await expect(confirmation.getByRole("button", { name: "确认撤销" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(more).toBeFocused();
  expect(changes).toEqual([]);
  await more.click();
  await page.getByRole("menuitem", { name: "更换链接" }).click();
  await button(page, "确认更换").click();
  await expect(page.getByText("链接已更换")).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "撤销链接" }).click();
  await button(page, "确认撤销").click();
  await expect(more).toHaveCount(0);
  expect(changes).toEqual(["POST", "DELETE"]);
});

test("矮屏阅读导航可滚到末章，底栏不会遮住操作", async ({ page }) => {
  const chapters = Array.from({ length: 18 }, (_, i) => `<h2>导航章节 ${i + 1}</h2>`).join("");
  const slug = await startReview(page, "frame", chapters);
  await page.goto(`/view/${slug}`);
  await expect(page.frameLocator(".report-frame").locator("body")).toContainText("导航章节 18");
  await page.setViewportSize({ width: 320, height: 200 });
  await button(page, "阅读目录").click();
  const menu = page.getByRole("region", { name: "阅读导航" });
  await menu.getByRole("button", { name: "目录", exact: true }).press("Escape");
  await expect(button(page, "阅读目录")).toBeFocused();
  await button(page, "阅读目录").press("Enter");
  await expect(menu).toBeVisible();
  await expect(menu).toBeInViewport({ ratio: 1 });
  const last = menu.getByRole("button", { name: /导航章节 18/ });
  await expect(last).toBeAttached();
  await button(page, "阅读目录").hover();
  await page.mouse.wheel(0, 2000);
  await expect(last).toBeInViewport({ ratio: 0.9 });
  await last.click();
  await expect(menu).toBeHidden();
});

test("查找与工作台一致，跳过隐藏内容，换行和定义列表不粘连", async ({ page }) => {
  const slug = await startReview(page, "frame", `
    <div style="display: none">不可检索文字</div>
    <p>换行前<br>换行后</p><dl><dt>术语</dt><dd>解释</dd></dl>
    <p>换行前换行后</p><p>术语解释</p>`);
  await page.goto("/view/" + slug);
  await expect(page.frameLocator(".report-frame").locator("dl")).toBeVisible();
  await page.keyboard.press("Control+f");
  const search = page.getByLabel("在汇报中查找");
  for (const text of ["换行前换行后", "术语解释", "换行前 换行后"]) {
    await search.fill(text);
    await expect(button(page, "查找结果")).toContainText("1 / 1");
  }
  await search.fill("不可检索文字");
  await expect(button(page, "查找结果")).toHaveText("未找到");
});

test("矮屏查找滚动与翻页不串层，清空或重新打开不显示旧命中", async ({ page }) => {
  const slug = await startReview(page, "frame", "<p>独立匹配目标</p>".repeat(55));
  await page.goto(`/view/${slug}`);
  const body = page.frameLocator(".report-frame").locator("body");
  await expect(body).toContainText("独立匹配目标");
  await page.setViewportSize({ width: 320, height: 200 });
  await page.keyboard.press("Control+f");
  const find = page.getByLabel("在汇报中查找");
  const results = button(page, "查找结果");
  await find.fill("独立匹配目标");
  await expect(results).toContainText("55");
  await results.click();
  const panel = page.locator(".find-matches");
  await expect(panel).toBeInViewport({ratio: 1});
  const offset = await body.evaluate(() => scrollY);
  await results.hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => panel.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  expect(await body.evaluate(() => scrollY)).toBe(offset);
  await panel.getByRole("button", { name: "下一页" }).click();
  await expect(panel.getByRole("button", { name: "下一页" })).toBeDisabled();
  await find.press("Escape");
  await expect(panel).toBeHidden();
  await find.clear();
  await expect(results).toBeDisabled();
  await find.press("Escape");
  await expect(find).toHaveCount(0);
  await page.keyboard.press("Control+f");
  await expect(find).toBeFocused();
  await expect(results).toBeDisabled();
});

test("查找支持恢复筛选、正文 Esc 和首页高亮的阅读时间", async ({ page }) => {
  await page.clock.install();
  const slug = await startReview(
    page,
    "frame",
    `
    <input type="search" oninput="document.getElementById('match').hidden=!!this.value">
    <div class="pages"><button>上页</button><span>1 / 1</span><button>下页</button></div>
    <div style="height:1100px">正文</div><p id="match">指定匹配内容</p>
    <div style="height:2200px"></div>`,
  );
  const url = "/view/" + slug;
  await page.goto(url);
  const frame = page.frameLocator(".report-frame");
  const filter = frame.locator('input[type="search"]');
  await filter.fill("保留");
  await filter.press("Control+f");
  const find = page.getByLabel("在汇报中查找");
  await find.fill("指定匹配内容");
  await expect(filter).toHaveValue("");
  const originalSize = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(button(page, "关闭查找")).toBeInViewport({ ratio: 1 });
  expect(await find.evaluate((node) => node.clientWidth)).toBeGreaterThanOrEqual(80);
  await button(page, "恢复筛选").click();
  await page.setViewportSize(originalSize);
  await expect(filter).toHaveValue("保留");
  await expect(find).toBeHidden();
  await expect.poll(() => filter.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press("Control+f");
  await find.fill("指定匹配内容");
  await frame.locator("#match").click();
  await page.keyboard.press("Escape");
  await expect(find).toBeHidden();
  await button(page, "返回刚才的位置").click();
  await expect(filter).toHaveValue("保留");
  await page.goto(
    url + "?source=home#find=" + encodeURIComponent("指定匹配内容"),
  );
  const highlighted = () =>
    filter.evaluate(() => CSS.highlights.has("viewer-find"));
  await expect.poll(highlighted).toBe(true);
  await page.mouse.move(310, 340);
  await page.mouse.wheel(0, 85);
  await page.clock.fastForward(4300);
  expect(await highlighted()).toBe(true);
  await page.mouse.wheel(0, 1350);
  await expect.poll(highlighted).toBe(false);
});

test("章节数跟随搜索和解决状态，保留零匹配章节", async ({ page }) => {
  await startReview(
    page,
    "frame",
    '</section><section class="card"><h2>第二章</h2>',
  );
  const cards = page.locator(".review-item-card");
  for (const [section, text] of [
    ["测试章节", "配色"],
    ["第二章", "排版"],
  ]) {
    await button(page, "章节 / 整篇").click();
    await page.locator(".review-composer").getByRole("combobox").click();
    await page.getByRole("option", { name: section, exact: true }).click();
    await page.getByPlaceholder("输入批注…").fill(text);
    await button(page, "保存").click();
    await expect(cards.getByText(text, { exact: true })).toBeVisible();
  }
  async function checkCounts(first: number, second: number) {
    const trigger = page.getByRole("combobox", { name: "按章节筛选批注" });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.getByRole("option", { name: "测试章节 · " + first }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "第二章 · " + second }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("listbox")).toBeHidden();
  }
  await button(page, "筛选与排序").click();
  await checkCounts(1, 1);
  await page.getByLabel("搜索批注").fill("排版");
  await checkCounts(0, 1);
  await page.getByLabel("搜索批注").clear();
  await cards
    .filter({ hasText: "配色" })
    .getByRole("button", { name: "标记解决" })
    .click();
  await expect(button(page, "已解决 1")).toBeVisible();
  await checkCounts(0, 1);
  await button(page, "已解决 1").click();
  await checkCounts(1, 0);
});

test("本机筛选随续读恢复，临时直达不改进度，自检发现失效章节", async ({
  page,
}) => {
  const slug = await startReview(
    page,
    "frame",
    '<input type="search" id="q"><a href="#%zz">失效章节</a><div style="height:2600px"></div>',
  );
  const url = "/view/" + slug;
  const q = page.frameLocator(".report-frame").locator("#q");
  await page.goto(url);
  await q.fill("本机条件");
  await q.evaluate(() => window.scrollTo(0, 1040));
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) =>
            k.startsWith("workspace:v1:reading:") &&
            JSON.parse(localStorage[k]).y === 1040 &&
            JSON.parse(localStorage[k]).searches.includes("本机条件"),
        ),
      ),
    )
    .toBeTruthy();
  await page.goto("/home");
  await page.goto(url + "#find=" + encodeURIComponent("失效章节"));
  await expect(q).toHaveValue("");
  // 先确认直达搜索已命中。真实滚轮事件让读者接管位置，取消尚未完成的布局对齐。
  await expect.poll(() => q.evaluate(() => CSS.highlights.has("viewer-find"))).toBe(true);
  await page.mouse.move(310, 340);
  await page.mouse.wheel(0, 620);
  await expect(button(page, "回到顶部")).toBeVisible();
  await page.goto("/home");
  await page.goto(url);
  await expect(q).toHaveValue("");
  await continueReading(page);
  await expect(q).toHaveValue("本机条件");
  await expect.poll(() => q.evaluate(() => window.scrollY)).toBe(1040);
  await button(page, "阅读目录").click();
  await button(page, "会前自检").click();
  await expect(
    page.getByRole("status").filter({ hasText: "章节跳转失效" }),
  ).toBeVisible();
});

test("工作台与存储空间删除汇报都要求确认回执，失败后可在原处重试", async ({ page }) => {
  for (const home of [true, false]) {
    const slug = await startReview(page, "bare");
    await page.goto(home ? "/home" : "/account/storage");
    const target = home
      ? page.locator(`[data-report-slug="${slug}"]`)
      : page.locator("article").filter({ has: page.locator(`a[href="/view/${slug}"]`) });
    await target.hover();
    await target.getByRole("button", { name: /^删除/ }).click();

    const input = page.getByLabel("删除汇报验证码");
    const modal = page.locator(".security-modal-body").filter({ has: input });
    const confirm = modal.getByRole("button", { name: "删除", exact: true });
    await expect(input).toBeVisible();
    const code = (await modal.innerText()).match(/\d{6}/)![0];
    await expect(confirm).toBeDisabled();
    await input.fill(code);
    await page.route("**/api/reports/" + slug, (route) =>
      route.fulfill({ status: 200, json: { ok: false } }), { times: 1 });
    await confirm.click();
    await expect(modal.getByRole("alert")).toContainText("删除失败");
    await expect(input).toHaveValue(code);
    await confirm.click();
    await expect(input).toBeHidden();
    await expect(target).toHaveCount(0);
  }
});

test("上传校验定位与提交锁定，失败后可继续编辑", async ({ page }) => {
  await page.goto("/new-report");
  const submit = button(page, "创建汇报");
  await submit.click();
  await expect(page.locator("#np-title")).toBeFocused();
  await page.locator("#np-title").fill("检查提交");
  await submit.click();
  await expect(page.locator(".upload-zone")).toBeFocused();
  await page.locator("input[type=file]").setInputFiles({
    name: "report.html",
    mimeType: "text/html",
    buffer: Buffer.from("<p>test</p>"),
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "wrong.txt", mimeType: "text/plain", buffer: Buffer.from("invalid"),
  });
  await expect(page.locator("#np-file-error")).toContainText("已保留原选择");
  await expect(page.locator(".file-name")).toHaveText("report.html");
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/reports", async (route) => {
    await wait;
    await route.fulfill({ status: 400, json: { error: "文件未通过检查" } });
  });
  await submit.click();
  await expect(page.locator("#np-title")).toBeDisabled();
  await expect(button(page, "更换文件")).toBeDisabled();
  release();
  await expect(page.getByText("文件未通过检查")).toBeVisible();
  await expect(page.locator("#np-title")).toBeEditable();
  await expect(page.locator("#np-title")).toHaveValue("检查提交");
});

test("来源结果打开对应卡片，待处理筛选命中区稳定", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    `
  <button data-source-key="ref-7" type="button">来源</button>
  <template id="ref-7" data-report-source><h3>Indexed title</h3><dl><dt>DOI</dt><dd>10.1000/test-ref</dd><dt>PMID</dt><dd>12345678</dd></dl></template>
  <dialog class="report-source-dialog">已定位来源</dialog>
  <script>document.querySelector("button[data-source-key]").onclick=()=>document.querySelector(".report-source-dialog").showModal()</script>`,
  );
  await startReview(page, "bare");
  await page.getByPlaceholder("输入批注…").fill("检查待处理筛选");
  await button(page, "保存").click();
  await expect(page.locator(".review-item-card")).toContainText(
    "检查待处理筛选",
  );
  await page.goto("/home");
  const search = page.getByRole("textbox", { name: "搜索汇报" });
  await search.fill("10.1000/test-ref 12345678");
  const source = page
    .locator('a[href="/view/' + slug + '#source=ref-7"]')
    .first();
  await expect(source).toContainText("来源");
  await source.click();
  await expect(
    page.frameLocator(".report-frame").locator(".report-source-dialog"),
  ).toBeVisible();
  await page.goto("/home");
  await search.clear();
  await search.press("Escape");
  const filter = page.getByRole("button", { name: /份待处理/ }).first();
  await expect(filter).toBeEnabled();
  await expect(page.getByText("搜索中…")).toHaveCount(0);
  const rect = await filter.boundingBox();
  await filter.hover();
  await expect(filter).toHaveCSS("text-decoration-line", "none");
  await expect(filter).toHaveCSS("background-color", "rgb(223, 238, 255)");
  await filter.click();
  await page.mouse.move(0, 0);
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect(filter).toHaveCSS("background-color", "rgb(217, 234, 255)");
  expect(await filter.boundingBox()).toEqual(rect);
  await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-pressed", "false");
});

test("讲解标记整理撤销不退出列表，第一项与最后一项停在边界", async ({
  page,
}) => {
  const slug = await startReview(page, "frame", "<p>示例</p>");
  await page.goto("/view/" + slug);
  await button(page, "阅读目录").click();
  await button(page, "标记").click();
  await button(page, "标记当前位置").click();
  await expect(button(page, "上一个")).toBeDisabled();
  await expect(button(page, "下一个")).toBeDisabled();
  await button(page, "整理").click();
  const name = page.getByLabel("标记名称 1");
  await name.fill("讲解一");
  await button(page, "更新为当前位置 1").click();
  await button(page, "移除讲解标记 1").click();
  await expect(name).toHaveCount(0);
  await button(page, "撤销").click();
  await expect(name).toHaveValue("讲解一");
});

test("分享写入拒绝无效的请求内容，不创建默认链接", async ({ page }) => {
  const slug = await startReview(page, "frame");
  const path = `/api/reports/${slug}/shares`;
  const headers = { Origin: new URL(page.url()).origin, "Content-Type": "application/json" };
  for (const data of ["{", "null", "[]", '{"passwordProtected":"true"}', '{"password":1234}']) {
    const response = await page.request.post(path, { headers, data });
    expect(response.status()).toBe(400);
  }
  const result = await page.request.get(path);
  expect((await result.json()).shares).toHaveLength(0);
});

test("新建面板确认放弃后再次打开不带旧草稿", async ({ page }) => {
  await page.goto("/account/shared");
  await button(page, "新建面板").click();
  const title = page.getByLabel("面板名称", { exact: true });
  await title.fill("即将放弃");
  await title.press("Escape");
  await button(page, "放弃").click();
  await button(page, "新建面板").click();
  await expect(title).toHaveValue("");
  await expect(button(page, "创建面板")).toBeDisabled();
});

test("面板改名只提交更改项，沿用服务端名称且不打断访客阅读", async ({ page }) => {
  const board = await createShareBoard(userId, "原始名称", null, null, null);
  const epoch = async () => (await db.query("SELECT access_epoch FROM share_boards WHERE id=$1", [board.id])).rows[0].access_epoch;
  const before = await epoch();
  await page.goto("/account/shared");
  await button(page, "更多面板操作（原始名称）").click();
  await page.getByRole("menuitem", { name: "面板设置" }).click();
  const save = button(page, "保存设置");
  await expect(save).toBeDisabled();
  await page.getByLabel("面板名称", { exact: true }).fill("名称   修改");
  const response = page.waitForResponse((r) => r.url().endsWith("/api/share-boards/" + board.id) && r.request().method() === "PATCH");
  await save.click();
  expect(Object.keys((await response).request().postDataJSON())).toEqual(["title"]);
  await expect(button(page, "更多面板操作（名称 修改）")).toBeVisible();
  expect(await epoch()).toBe(before);
});

test("分享管理在停留期间跟随链接与面板到期，禁用复制和公开入口", async ({ page }) => {
  const slug = await startReview(page, "frame");
  const share = await createReportShare({ userId, userEmail: email, slug, passwordProtected: false, expiresInDays: 1 });
  const board = await createShareBoard(userId, "到期验收", null, null, new Date(Date.now() + 86400000));
  await page.clock.install();
  await page.goto("/account/shared");
  const card = page.locator("article").filter({ hasText: "到期验收" });
  const copy = card.getByRole("button", { name: "复制链接" });
  await expect(copy).toBeEnabled();
  await page.getByRole("tab", { name: "分享链接" }).click();
  const row = page.locator(`[data-share-item="${share.id}"]`);
  await expect(row).toContainText("生效中");
  await page.clock.fastForward(86401000);
  await expect(row).toContainText("已过期");
  await expect(row.getByRole("button", { name: "复制链接" })).toBeDisabled();
  await page.getByRole("tab", { name: "分享面板" }).click();
  await expect(card).toContainText("已过期");
  await expect(copy).toBeDisabled();
  await button(page, "更多面板操作（" + board.title + "）").click();
  const unavailable = page.getByRole("menuitem", { name: "打开面板" });
  await expect(unavailable).toBeDisabled();
  await expect(unavailable).toHaveCSS("cursor", "not-allowed");
  await page.getByRole("menuitem", { name: "面板设置" }).click();
  await expect(page.getByRole("dialog").getByText("已过期", { exact: true })).toBeVisible();
});

test("生效中筛选在链接到期后更新，已打开的设置仍可续期", async ({ page }) => {
  const slug = await startReview(page, "frame");
  for (let i = 0; i < 3; i++) {
    await createReportShare({ userId, userEmail: email, slug, passwordProtected: false });
  }
  const share = await createReportShare({
    userId, userEmail: email, slug, passwordProtected: false, expiresInDays: 1,
  });
  await page.clock.install();
  await page.goto("/account/shared");
  await page.getByRole("tab", { name: "分享链接" }).click();
  await page.getByRole("combobox", { name: "分享状态" }).click();
  await page.getByRole("option", { name: "生效中" }).click();
  const row = page.locator(`[data-share-item="${share.id}"]`);
  await row.getByRole("button", { name: "更多链接操作" }).click();
  await page.getByRole("menuitem", { name: "分享设置" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(86401000);
  await expect(row).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox", { name: "有效期" }).click();
  await page.getByRole("option", { name: "7 天", exact: true }).click();
  await button(page, "保存设置").click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("生效中");
});

test("分享管理按备注命中折叠项，查看整组无需内层滚动", async ({ page }) => {
  const slug = await startReview(page, "frame");
  for (let i = 0; i < 4; i++) {
    const share = await createReportShare({
      userEmail: email,
      userId,
      slug,
      passwordProtected: false,
    });
    await db.query("UPDATE report_shares SET note=$1 WHERE id=$2", [
      "验收用途" + i,
      share.id,
    ]);
  }
  await page.goto("/account/shared");
  await page.getByRole("tab", { name: "分享链接" }).click();
  const group = page.locator(
    '[data-share-link-card][data-report-slug="' + slug + '"]',
  );
  await expect(group.locator("[data-share-item]")).toHaveCount(3);
  await group.getByRole("button", { name: /展开全部/ }).click();
  await expect(group.locator("[data-share-item]")).toHaveCount(4);
  await group.getByRole("button", { name: "收起", exact: true }).click();
  const toolbar = page.locator("[data-share-toolbar]");
  const search = toolbar.getByLabel("搜索分享");
  const heights = await toolbar
    .locator(".toolbar-search, [role='combobox']")
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
  expect(heights).toEqual([36, 36, 36]);
  await search.fill("验收用途0");
  await page.getByRole("tab", { name: "分享面板" }).click();
  await expect(group).toBeHidden();
  await page.getByRole("tab", { name: "分享链接" }).click();
  await expect(search).toHaveValue("验收用途0");
  await expect(group.locator("[data-share-item]")).toHaveCount(1);
  await expect(group).toContainText("验收用途0");
  await button(page, "编辑链接备注").click();
  const draft = page.getByLabel("链接备注", { exact: true });
  await draft.fill("新用途");
  await search.fill("验收用途2");
  await expect(group).toContainText("验收用途2");
  await search.fill("验收用途0");
  await expect(draft).toHaveValue("新用途");
  await expect(search).toBeFocused();
  await page.route("**/api/shares/*", (route) =>
    route.fulfill({ json: { ok: false } }), { times: 1 });
  await button(page, "保存备注").click();
  await expect(draft).toHaveValue("新用途");
  await button(page, "重试保存备注").click();
  await expect(group).toHaveCount(0);
  await search.fill("新用途");
  await expect(group).toContainText("新用途");
  const edit = button(page, "编辑链接备注");
  await edit.press("Enter");
  await expect(draft).toBeFocused();
  await draft.fill("新用途二");
  await draft.press("Enter");
  await expect(edit).toHaveText("新用途二");
  await expect(edit).toBeFocused();
});

test("已解决批注收到新回复仍可按未读查看，阅读不改变状态", async ({ page }) => {
  await startReview(page, "bare");
  const text = "检查未读" + randomUUID();
  await page.getByPlaceholder("输入批注…").fill(text);
  await button(page, "保存").click();
  await expect(page.locator(".review-item-card")).toContainText(text);
  await button(page, "标记解决").click();
  await expect(page.locator(".review-item-card")).toHaveCount(0);
  await db.query(
    "INSERT INTO report_review_replies(id,item_id,author_role,author_name,body) SELECT $1,id,'reviewer','审阅人','回复验收' FROM report_review_items WHERE body=$2",
    [randomUUID(), text],
  );
  // 第一条回复来自对方，首次绘制处理状态时就应有未读筛选入口。
  await page.addInitScript(() => {
    if (window !== window.top) return;
    function inspect() {
      if (!document.querySelector(".review-drawer .review-segment")) {
        requestAnimationFrame(inspect);
        return;
      }
      document.documentElement.dataset.firstNavigation =
        String(!!document.querySelector(".review-navigation"));
    }
    requestAnimationFrame(inspect);
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-first-navigation", "true");
  await button(page, "筛选与排序").click();
  await button(page, "只看未读 1").click();
  const card = page.locator(".review-item-card");
  await expect(card).toContainText("回复验收");
  await expect(card.getByLabel("未读")).toBeVisible();
  await card.click();
  await expect(card.getByLabel("未读")).toHaveCount(0);
  await expect(card).toHaveAttribute("data-resolved", "true");
});

test("续读先展开动态列表，再恢复搜索词和匹配页码", async ({ page }) => {
  const slug = await startReview(
    page,
    "frame",
    `
 <button id="reveal">查看明细</button>
 <div id="panel" hidden>
 <input type="search" id="term"><button id="next">翻页</button><output id="position">1</output>
 </div><div style="height:2400px"></div>
 <script>
 const panel=document.querySelector('#panel'),term=document.querySelector('#term'),position=document.querySelector('#position');
 function show(){panel.hidden=false;term.value="";position.value="1"}
 document.querySelector('#reveal').onclick=show;
 document.querySelector('#next').onclick=()=>position.value="2";
 term.oninput=()=>position.value="1";
 window.reportUI={
 capture:()=>({shown:!panel.hidden,page:position.value}),
 restore:(root,state)=>{if(state?.shown){if(panel.hidden)show();position.value=state.page}}
 };
 </script>`,
  );
  await page.goto("/view/" + slug);
  const frame = page.frameLocator(".report-frame");
  await frame.locator("#reveal").click();
  await frame.locator("#term").fill("样本编号");
  await frame.locator("#next").click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) =>
            k.startsWith("workspace:v1:reading:") &&
            localStorage[k].includes("样本编号") &&
            JSON.parse(JSON.parse(localStorage[k]).state).widgets?.page === "2",
        ),
      ),
    )
    .toBeTruthy();
  await page.reload();
  await expect(frame.locator("#panel")).toBeHidden();
  await continueReading(page);
  await expect(frame.locator("#term")).toHaveValue("样本编号");
  await expect(frame.locator("#position")).toHaveText("2");
});

test("分享定位优先保留阅读区内的稳定条目，搜索词只留在本机", async ({
  page,
}) => {
  const slug = await startReview(
    page,
    "frame",
    `
 <input type="search" id="query">
 <h3 style="margin:0;position:absolute;top:28vh">小节标题</h3>
 <div style="position:absolute;top:50vh" data-entry-key="sample-7">样本 7</div>
 <div style="height:1800px"></div>
 <script>window.reportUI={locate:key=>document.querySelector('[data-entry-key="'+key+'"]')}</script>`,
  );
  await page.goto("/view/" + slug);
  const q = page.frameLocator(".report-frame").locator("#query");
  await q.fill("本机搜索");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some((k) => {
          if (!k.startsWith("workspace:v1:reading:")) return false;
          const pos = JSON.parse(localStorage[k]);
          return (
            pos.searches?.includes("本机搜索") &&
            JSON.parse(pos.state).key === "sample-7" &&
            !pos.state.includes("本机搜索")
          );
        }),
      ),
    )
    .toBeTruthy();
});

test("直达审阅的首帧与正文就绪后侧栏和画布同位", async ({ page }) => {
  const slug = await uploadReviewReport(page, "frame");
  const rail = page.locator(".review-drawer-rail");
  const canvas = page.locator(".review-canvas-pane");
  for (const width of [390, 1200, 1696]) {
    await page.setViewportSize({ width, height: 800 });
    let checkRail: () => Promise<void>;
    let checkCanvas: () => Promise<void>;
    await beforeHydration(page, "/view/" + slug + "?reviews=1", async () => {
      await expect(rail).toBeVisible();
      await expect(rail).toHaveCSS("height", "800px");
      checkRail = await trackBounds(rail);
      checkCanvas = await trackBounds(canvas);
    });
    await expect(page.locator(".report-frame[data-document-ready]")).toBeVisible();
    await expect(rail).toBeInViewport();
    await checkRail!();
    await checkCanvas!();
  }
});

test("草稿初始化完成前不接受随后会被覆盖的编辑", async ({ page }) => {
  await page.goto("/new-report");
  const title = page.locator("#np-title");
  await title.fill("本地草稿");
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage)
    .some((key) => key.endsWith(":/new-report:new") && sessionStorage[key].includes("本地草稿")))).toBe(true);
  await beforeHydration(page, "/new-report", async () => {
    await expect(title).toBeVisible();
    expect(await title.isEditable()).toBe(false);
  });
  await expect(title).toBeEditable();
  await expect(title).toHaveValue("本地草稿");
  await title.fill("继续编辑");
  await expect(title).toHaveValue("继续编辑");
});

test("本地预览读取、就绪和失败时弹窗边界稳定", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/new-report");
  await page.evaluate(() => {
    const text = File.prototype.text;
    File.prototype.text = async function () {
      await new Promise((resolve) => {
        window.addEventListener("read-preview", resolve, { once: true });
        document.documentElement.dataset.reading = this.name;
      });
      if (this.name === "error.html") throw new Error("Read failed");
      return text.call(this);
    };
  });
  for (const name of ["report.html", "error.html"]) {
    await page.locator("input[type=file]").setInputFiles({
      name, mimeType: "text/html", buffer: Buffer.from("<p>文件已就绪</p>"),
    });
    await button(page, "预览").click();
    const dialog = page.getByRole("dialog", { name: "本地预览" });
    await expect(dialog.getByText("正在读取文件…")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-reading", name);
    const check = await trackBounds(dialog);
    await page.evaluate(() => window.dispatchEvent(new Event("read-preview")));
    if (name === "report.html") {
      await expect(dialog.frameLocator("iframe").getByText("文件已就绪")).toBeVisible();
    } else {
      await expect(dialog.getByRole("alert")).toContainText("无法预览");
    }
    await check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});

test("正文检索回执到达前保留完整列表，不闪过空结果或部分匹配", async ({ page }) => {
  const slug = await uploadReviewReport(page, "frame", "正文唯一命中");
  await uploadReviewReport(page, "bare");
  await page.goto("/home");
  const cards = page.locator("[data-report-slug]");
  const before = await cards.count();
  expect(before).toBeGreaterThan(1);
  const checkList = await trackBounds(cards.first());
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/reports/search?*", async (route) => {
    await gate.promise;
    await route.continue();
  });
  const search = page.getByRole("textbox", { name: "搜索汇报" });
  await search.fill("正文唯一命中");
  await search.press("Enter");
  try {
    await expect(page.getByText("搜索中…").first()).toBeVisible();
    expect(await cards.count()).toBe(before);
    await checkList();
  } finally {
    gate.resolve();
  }
  await expect(cards).toHaveCount(1);
  await expect(cards).toHaveAttribute("data-report-slug", slug);
});

test("直达审阅等待目标详情时不闪过列表", async ({ page }) => {
  await startReview(page, "bare");
  await page.getByPlaceholder("输入批注…").fill("直达详情");
  await button(page, "保存").click();
  await expect(page.locator(".review-item-card")).toContainText("直达详情");
  const detail = await holdReviewDetail(page);
  await page.reload();
  await detail.captured;
  try {
    await expect(page.locator(".review-drawer-head")).toContainText("1");
    expect(await page.getByRole("button", { name: /第一轮/ }).count()).toBe(0);
  } finally {
    await detail.release();
  }
  await expect(page.locator(".review-item-card")).toContainText("直达详情");
});

test("工作台、表单、指南和账户页首屏在脚本接管前后保持原位", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const slug = await uploadReviewReport(page, "frame");
  for (const path of [
    "/home", "/guide", "/new-report", "/edit/" + slug, "/account",
    "/account/security-log", "/account/api-usage", "/account/sessions",
    "/account/storage", "/account/shared", "/account/invitations",
  ]) {
    await test.step(path, async () => {
      await checkFirstLayout(page, path, path === "/home" ? '[aria-label="搜索汇报"]'
        : path.startsWith("/edit/") || path === "/new-report" ? "#np-title" : "h1");
      expect(new URL(page.url()).pathname).toBe(path);
    });
  }
});

test("创建成功但响应丢失后刷新，沿用原操作且只创建一份汇报",async({page})=>{
  await page.goto("/new-report");
  // 浏览器照常编码并上传 multipart，服务端已返回成功后才模拟断线。
  await page.evaluate(()=>{
    const send=window.fetch.bind(window);
    window.fetch=async(input,init)=>{
      const response=await send(input,init);
      if(new URL(response.url).pathname==="/api/reports"&&init?.method==="POST"&&response.ok){
        await response.arrayBuffer();
        throw new TypeError("response lost");
      }
      return response;
    };
  });
  const submitted=()=>page.waitForResponse(res=>res.url().endsWith("/api/reports")&&res.request().method()==="POST");
  const title=page.locator("#np-title");
  await title.fill("重试验证");
  const choose=()=>page.locator("input[type=file]").setInputFiles({
    name:"report.html",mimeType:"text/html",buffer:Buffer.from(`<!doctype html><html><head><script>window.sample = '<body><header class="rpt-head">示例</header>'</script></head>
    <body data-note="a > b"><header class='rpt-head'>原始标题</header><main id="verified">重试验证</main></body></html>`)
  });
  await choose();
  const [first]=await Promise.all([submitted(),button(page,"创建汇报").click()]);
  expect(first.ok()).toBe(true);
  const original=await first.json();
  const id=await first.request().headerValue("idempotency-key");
  await expect(page.getByText(/暂时无法确认保存结果/)).toBeVisible();
  await page.reload();
  await expect(title).toHaveValue("重试验证");
  await choose();
  const [second]=await Promise.all([submitted(),button(page,"创建汇报").click()]);
  expect(second.ok()).toBe(true);
  expect(id).toBeTruthy();
  expect(await second.request().headerValue("idempotency-key")).toBe(id);
  expect(await second.json()).toEqual(original);
  await expect(page).toHaveURL(new RegExp("/view/"+original.slug+"$"));
  const frame=page.frameLocator("iframe.report-frame");
  await expect(frame.locator("[data-viewer-header] h1")).toHaveText("重试验证");
  await expect(frame.locator("#verified")).toHaveText("重试验证");
  await expect(frame.locator(".rpt-head")).toHaveCount(0);
  expect(await frame.locator("#verified").evaluate(el=>Reflect.get(el.ownerDocument.defaultView!,"sample"))).toContain("示例");
});
