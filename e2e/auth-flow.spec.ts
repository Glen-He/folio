import { beforeHydration, checkFirstLayout, trackBounds } from "./support/layout";
import { devices, expect, test, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { auth } from "@/features/auth/auth";
import { db } from "@/infrastructure/database/client";
import { decryptSharePasscode, decryptShareToken } from "@/features/sharing/share-credentials";
import { reportArtifactDir, userReportsDir } from "@/features/reports/storage/report-storage";
import { isGuestEmail } from "@/features/auth/guest/guest-identity";

/** 测量布局前等待实际入场动画结束，忽略持续播放的装饰动画。 */
async function waitForMotion(locator: Locator) {
  await locator.evaluate(async (element) => {
    const motions = element.getAnimations({ subtree: true }).filter(
      (motion) => Number.isFinite(motion.effect?.getComputedTiming().endTime),
    );
    await Promise.allSettled(motions.map((motion) => motion.finished));
  });
}

const fixture = {
  userId: "",
  email: `login-${randomUUID()}@example.test`,
  password: "Strong-login-password-2026!",
  reportId: randomUUID(),
  reportSlug: `share_ui_${randomUUID().slice(0, 8)}`,
  storageKey: `a_${randomUUID().replaceAll("-", "")}`,
  reportTitle: "分享弹窗布局测试",
  dragReports: [
    { title: "排序测试 · 今日一", date: "2026-09-01", sortOrder: 0 },
    { title: "排序测试 · 今日二", date: "2026-09-01", sortOrder: 1 },
    { title: "排序测试 · 今日三", date: "2026-09-01", sortOrder: 2 },
    { title: "排序测试 · 昨日一", date: "2026-08-30", sortOrder: 0 },
    { title: "排序测试 · 昨日二", date: "2026-08-30", sortOrder: 1 },
  ].map((report) => ({
    ...report,
    id: randomUUID(),
    slug: `drag_${randomUUID().slice(0, 8)}`,
    storageKey: `a_${randomUUID().replaceAll("-", "")}`,
  })),
};

test.beforeAll(async () => {
  const context = await auth.$context;
  const user = await context.internalAdapter.createUser(
    {
      name: "E2E Login",
      email: fixture.email,
      emailVerified: true,
    },
    { method: "test" },
  );
  fixture.userId = user.id;
  await db.query(`UPDATE "user" SET role = 'admin' WHERE id = $1`, [user.id]);
  const passwordHash = await context.password.hash(fixture.password);
  await db.query(
    `INSERT INTO account
       (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $2, $3, NOW())`,
    [randomUUID(), user.id, passwordHash],
  );
  const reportHtml =
    "<!doctype html><html><body><main style='height:1200px'>report</main></body></html>";
  await db.query(
    `INSERT INTO reports
       (id, user_id, slug, revision_id, title, date, tag, description, keywords,
        sort_order, size_bytes, storage_key)
     VALUES ($1, $2, $3, $4, $5, '2026-08-31', '', '', '', 0, $6, $7)`,
    [
      fixture.reportId,
      user.id,
      fixture.reportSlug,
      randomUUID(),
      fixture.reportTitle,
      Buffer.byteLength(reportHtml),
      fixture.storageKey,
    ],
  );
  const dir = reportArtifactDir(user.id, fixture.storageKey);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    `${dir}/report.html`,
    reportHtml,
  );
  for (const report of fixture.dragReports) {
    await db.query(
      `INSERT INTO reports
         (id, user_id, slug, revision_id, title, date, tag, description, keywords,
          sort_order, size_bytes, storage_key)
       VALUES ($1, $2, $3, $4, $5, $6, '', '', '', $7, $8, $9)`,
      [
        report.id,
        user.id,
        report.slug,
        randomUUID(),
        report.title,
        report.date,
        report.sortOrder,
        Buffer.byteLength(reportHtml),
        report.storageKey,
      ],
    );
    const reportDir = reportArtifactDir(user.id, report.storageKey);
    await fs.mkdir(reportDir, { recursive: true });
    await fs.writeFile(`${reportDir}/report.html`, reportHtml);
  }
});

test.afterAll(async () => {
  if (fixture.userId) {
    await fs.rm(userReportsDir(fixture.userId), {
      recursive: true,
      force: true,
    });
    await db.query(`DELETE FROM registration_invites WHERE created_by = $1`, [
      fixture.userId,
    ]);
    await db.query(`DELETE FROM "user" WHERE id = $1`, [fixture.userId]);
  }
});

test("登录注册滑块连续滑动，快速反向与减弱动效保持正确落点", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.getByTestId("auth-form")).toHaveAttribute("data-hydrated", "true");
  const thumb = page.locator(".auth-tabs .segmented-thumb");
  const login = page.locator(".auth-tabs button").first();
  const signup = page.locator(".auth-tabs button").last();
  const start = (await thumb.boundingBox())!;
  // 在同一页面任务内采样，确保反向操作发生在滑块仍在运动时。
  const result = await thumb.evaluate(async (element) => {
    const [first, last] = element.parentElement!.querySelectorAll("button");
    last.click();
    await new Promise(requestAnimationFrame);
    const slide = element.getAnimations().find((a) => a instanceof CSSTransition);
    if (!slide) throw new Error("missing thumb transition");
    slide.pause();
    const duration = Number(slide.effect!.getTiming().duration);
    slide.currentTime = duration / 2;
    const middle = element.getBoundingClientRect().left;
    slide.play();
    first.click();
    await new Promise(requestAnimationFrame);
    const reversed = element.getBoundingClientRect().left;
    return { duration, middle, reversed };
  });
  expect(result.duration).toBeGreaterThan(0);
  expect(result.middle).toBeGreaterThan(start.x);
  expect(result.middle).toBeLessThan(start.x + start.width);
  expect(result.reversed).toBeLessThan(start.x + start.width);
  await waitForMotion(thumb);
  await expect(login).toHaveAttribute("aria-pressed", "true");
  expect((await thumb.boundingBox())!.x).toBeCloseTo(start.x, 0);
  await signup.click();
  await waitForMotion(thumb);
  expect((await thumb.boundingBox())!.x).toBeCloseTo(start.x + start.width, 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login.focus();
  await page.keyboard.press("Enter");
  await expect(login).toHaveAttribute("aria-pressed", "true");
  expect(await thumb.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect((await thumb.boundingBox())!.x).toBeCloseTo(start.x, 0);
});

test("登录与注册切换不会改变认证卡片尺寸", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "chromium",
    "布局回归只需在 Chromium 执行一次",
  );

  const previous = await db.query<{
    registration_enabled: boolean;
    invite_required: boolean;
    updated_by: string | null;
  }>(
    `SELECT registration_enabled, invite_required, updated_by
     FROM registration_settings
     WHERE id = TRUE`,
  );
  const policy = previous.rows[0];
  if (!policy) throw new Error("registration settings singleton is missing");

  // 注册策略只控制提交权限，不能隐藏注册入口。
  await db.query(
    `UPDATE registration_settings
     SET registration_enabled = FALSE,
         invite_required = FALSE,
         updated_at = NOW()
     WHERE id = TRUE`,
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "注册", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "注册", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "当前暂未开放注册", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "当前暂未开放注册", exact: true }),
  ).toBeDisabled();

  await db.query(
    `UPDATE registration_settings
     SET registration_enabled = TRUE,
         invite_required = FALSE,
         updated_at = NOW()
     WHERE id = TRUE`,
  );

  try {
    const measureLayout = async () => {
      const selectors = [
        ".auth-stage",
        ".auth-title",
        ".auth-subtitle",
        ".auth-tabs",
        "#auth-email",
        "#auth-password",
        ".auth-actions",
        ".auth-submit",
        ".auth-guest",
      ];
      return Object.fromEntries(
        await Promise.all(
          selectors.map(async (selector) => {
            const box = await page.locator(selector).boundingBox();
            expect(box).not.toBeNull();
            return [
              selector,
              {
                x: box!.x,
                y: box!.y,
                width: box!.width,
                height: box!.height,
              },
            ];
          }),
        ),
      );
    };

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(page.getByTestId("auth-form")).toHaveAttribute(
        "data-hydrated",
        "true",
      );
      await expect(
        page.getByRole("button", { name: "注册", exact: true }),
      ).toBeVisible();
      await expect(page.locator("body")).toBeFocused();

      const loginLayout = await measureLayout();
      const loginSubmit = await page.locator(".auth-submit").boundingBox();
      const loginGuest = await page.locator(".auth-guest").boundingBox();
      const forgotPassword = await page
        .getByRole("link", { name: "忘记密码？" })
        .boundingBox();
      expect(loginLayout[".auth-tabs"]?.height).toBe(36);
      expect(loginLayout["#auth-email"]?.height).toBe(44);
      expect(loginLayout["#auth-password"]?.height).toBe(44);
      expect(loginSubmit).not.toBeNull();
      expect(loginGuest).not.toBeNull();
      expect(loginSubmit?.height).toBe(36);
      expect(loginGuest?.height).toBe(36);
      expect(loginSubmit?.width).toBe(loginGuest?.width);
      expect(loginSubmit!.x).toBeLessThan(loginGuest!.x);
      expect(forgotPassword).not.toBeNull();
      // 窄屏为校验信息多预留一行，切换模式时共用同一高度。
      const extraErrorLine = viewport.width <= 480 ? 20 : 0;
      expect(
        loginLayout["#auth-email"]!.y -
          (loginLayout[".auth-tabs"]!.y + loginLayout[".auth-tabs"]!.height),
      ).toBe(32);
      expect(
        forgotPassword!.y -
          (loginLayout["#auth-password"]!.y +
            loginLayout["#auth-password"]!.height),
      ).toBe(24 + extraErrorLine);
      await page.getByRole("button", { name: "注册", exact: true }).click();
      await expect(page.getByRole("heading", { name: "创建账号" })).toBeVisible();
      await waitForMotion(page.locator(".auth-stage"));
      const registrationLayout = await measureLayout();
      const registrationSubmit = await page.locator(".auth-submit").boundingBox();

      expect(registrationLayout).toEqual(loginLayout);
      expect(registrationSubmit).not.toBeNull();
      expect(registrationSubmit).toEqual(loginSubmit);

      const inviteInput = page.getByLabel("邀请码（选填）", { exact: true });
      const inviteLabel = page.locator('label[for="auth-invite-code"]');
      const inputBeforeFocus = await inviteInput.boundingBox();
      const signupActions = await page.locator(".auth-actions").boundingBox();
      const labelBeforeFocus = await inviteLabel.boundingBox();
      expect(inputBeforeFocus).not.toBeNull();
      expect(signupActions).not.toBeNull();
      expect(inputBeforeFocus?.height).toBe(44);
      expect(
        signupActions!.y - (inputBeforeFocus!.y + inputBeforeFocus!.height),
      ).toBe(34 + extraErrorLine);
      expect(labelBeforeFocus).not.toBeNull();
      expect(labelBeforeFocus!.y).toBeGreaterThan(inputBeforeFocus!.y);

      await inviteInput.click();
      await waitForMotion(inviteLabel);
      const labelAfterFocus = await inviteLabel.boundingBox();
      expect(labelAfterFocus).not.toBeNull();
      expect(labelAfterFocus!.y).toBeLessThan(inputBeforeFocus!.y);
      await expect(inviteLabel).toHaveCSS("color", "rgb(8, 102, 216)");

      await inviteInput.fill("ABC123");
      await inviteInput.press("Tab");
      await expect(inviteLabel).toHaveCSS("color", "rgb(110, 110, 115)");
      const labelAfterBlur = await inviteLabel.boundingBox();
      expect(labelAfterBlur).not.toBeNull();
      expect(labelAfterBlur!.y).toBeLessThan(inputBeforeFocus!.y);
    }

  } finally {
    await db.query(
      `UPDATE registration_settings
       SET registration_enabled = $1,
           invite_required = $2,
           updated_by = $3,
           updated_at = NOW()
       WHERE id = TRUE`,
      [policy.registration_enabled, policy.invite_required, policy.updated_by],
    );
  }
});

test("注册验证码使用单输入框并阻止重复自动提交", async ({ page }) => {
  const previous = await db.query<{
    registration_enabled: boolean;
    invite_required: boolean;
    updated_by: string | null;
  }>(
    `SELECT registration_enabled, invite_required, updated_by
     FROM registration_settings
     WHERE id = TRUE`,
  );
  const policy = previous.rows[0];
  if (!policy) throw new Error("registration settings singleton is missing");

  await db.query(
    `UPDATE registration_settings
     SET registration_enabled = TRUE,
         invite_required = FALSE,
         updated_at = NOW()
     WHERE id = TRUE`,
  );

  try {
    await page.clock.install();
    let verificationRequests = 0;
    await page.route("**/api/auth/register/send-otp", async (route) => {
      await route.fulfill({ json: { success: true } });
    });
    await page.route("**/api/auth/register", async (route) => {
      verificationRequests += 1;
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ error: "测试验证码无效" }),
      });
    });

    await page.goto("/");
    await page.getByRole("button", { name: "注册", exact: true }).click();
    await page.getByLabel("邮箱", { exact: true }).fill("otp-ui@example.test");
    await page.getByLabel("设置密码", { exact: true }).fill("Password1");
    const authStageBefore = await page.locator(".auth-stage").boundingBox();
    await page
      .getByRole("button", { name: "获取验证码", exact: true })
      .click();

    const registrationDialog = page.getByRole("dialog", {
      name: "验证邮箱",
    });
    await expect(registrationDialog).toBeVisible();
    await waitForMotion(registrationDialog);
    const authStageAfter = await page.locator(".auth-stage").boundingBox();
    expect(authStageAfter).toEqual(authStageBefore);
    await expect(page.getByLabel("设置密码", { exact: true })).toHaveValue(
      "Password1",
    );

    const otpInput = registrationDialog.getByLabel("验证码", { exact: true });
    await expect(otpInput).toHaveCount(1);
    await expect(otpInput).toHaveClass(/otp-field-input/);
    await expect(otpInput).toHaveAttribute("maxlength", "6");
    await expect(otpInput).toHaveAttribute("autocomplete", "one-time-code");

    const resend = registrationDialog.locator(".otp-field-send");
    await expect(resend).toBeDisabled();
    // 后台休眠仅触发一次过期回调，倒计时仍按实际时间结束。
    await page.clock.fastForward(61_000);
    await expect(resend).toHaveText("重新发送");
    await expect(resend).toBeEnabled();

    // 模拟 Safari 在一次 AutoFill 中连续派发两个相同 input 事件。
    await otpInput.evaluate((element) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "123456");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      setter?.call(input, "123456");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect.poll(() => verificationRequests).toBe(1);
  } finally {
    await db.query(
      `UPDATE registration_settings
       SET registration_enabled = $1,
           invite_required = $2,
           updated_by = $3,
           updated_at = NOW()
       WHERE id = TRUE`,
      [policy.registration_enabled, policy.invite_required, policy.updated_by],
    );
  }
});

test("游客登录与退出仍完整创建并销毁临时账号", async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    // 两个浏览器项目并行时使用独立客户端地址，避免共享同一个游客限流桶。
    extraHTTPHeaders: {
      "x-forwarded-for":
        testInfo.project.name === "webkit" ? "198.51.100.42" : "198.51.100.41",
    },
  });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "游客登录" }).click();
  await expect(page).toHaveURL(/\/home$/);
  const guestNotice = page.locator(".top-notice-card");
  await expect(guestNotice).toContainText("游客登录成功");
  await expect(guestNotice).toHaveCSS("min-height", "56px");
  await expect(guestNotice).toHaveCSS("border-radius", "16px");
  await expect(guestNotice).toHaveCSS(
    "background-color",
    "color(srgb 0.976471 0.976471 0.984314 / 0.95)",
  );

  const session = await page.request.get("/api/auth/get-session");
  expect(session.status()).toBe(200);
  const sessionBody = (await session.json()) as { user?: { email?: string } };
  expect(isGuestEmail(sessionBody.user?.email ?? "")).toBe(true);

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/account/invitations");
  await expect(page).toHaveURL(/\/account$/);
  const inviteAccess = await page.request.get("/api/account/invites");
  expect(inviteAccess.status()).toBe(403);

  await context.addCookies([{ name: "other_session", value: "preserve", url: page.url() }]);
  const endSessionStatus = await page.evaluate(async () => {
    const response = await fetch("/api/auth/end-session", { method: "POST" });
    return response.status;
  });
  expect(endSessionStatus).toBe(200);
  expect((await context.cookies()).some((cookie) => cookie.name === "other_session")).toBe(true);
  const after = await page.evaluate(async () => {
    const response = await fetch("/api/auth/get-session");
    return response.json();
  });
  expect(after).toBeNull();
  await context.close();
});

test("首页卡片可流畅跨间隙和跨日期排序", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto("/");
  await expect(page.getByTestId("auth-form")).toHaveAttribute(
    "data-hydrated",
    "true",
  );
  await page.getByLabel("邮箱").fill(fixture.email);
  await page.getByLabel("密码", { exact: true }).fill(fixture.password);
  await page
    .locator("form")
    .getByRole("button", { name: "登录", exact: true })
    .click();
  await expect(page).toHaveURL(/\/home$/);

  async function dayOrder(date: string) {
    return page
      .locator(
        `[data-report-card-date="${date}"]:not([data-dnd-placeholder])`,
      )
      .evaluateAll((elements) =>
        elements.map((element) =>
          element.getAttribute("data-report-dnd-slug"),
        ),
      );
  }

  async function dragToPoint(
    sourceSlug: string,
    point: { x: number; y: number },
    expectedOrder: string[],
    approach?: {
      point: { x: number; y: number };
      verify: () => Promise<void>;
    },
    outcome: "saved" | "hover" | "conflict" = "saved",
  ) {
    const source = page.locator(`[data-report-dnd-slug="${sourceSlug}"]`);
    const cardSurface = source.locator(":scope > div > a").first();
    const restingShadow = await cardSurface.evaluate(
      (element) => getComputedStyle(element).boxShadow,
    );
    const sourceBox = await source.boundingBox();
    expect(sourceBox).not.toBeNull();
    await page.mouse.move(
      sourceBox!.x + sourceBox!.width / 2,
      sourceBox!.y + sourceBox!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      sourceBox!.x + sourceBox!.width / 2 + 10,
      sourceBox!.y + sourceBox!.height / 2,
      { steps: 2 },
    );
    await expect(
      page.locator(`[data-report-dnd-slug="${sourceSlug}"][data-dnd-dragging]`),
    ).toBeVisible();
    await expect(cardSurface).toHaveCSS("box-shadow", restingShadow);
    if (approach) {
      await page.mouse.move(approach.point.x, approach.point.y, { steps: 10 });
      await approach.verify();
    }
    await page.mouse.move(point.x, point.y, { steps: 14 });
    await expect(page.locator(`[data-report-dnd-slug="${sourceSlug}"][data-dnd-placeholder]`)).toHaveCount(1);
    // 等待引擎把占位节点移入目标槽位，避免在上一轮碰撞计算中松手。
    await expect.poll(() => page
      .locator("[data-report-dnd-slug]:not([data-dnd-dragging])")
      .evaluateAll((cards) => cards.map((card) => card.getAttribute("data-report-dnd-slug"))),
    ).toEqual(expectedOrder);
    await waitForMotion(page.locator("body"));
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "POST" &&
        new URL(candidate.url()).pathname === "/api/reports/reorder",
    );
    if (outcome === "conflict") {
      await page.mouse.up();
      expect((await response).status()).toBe(409);
      return;
    }
    const drop = await page.evaluateHandle((slug) => {
      const trace: Array<{
        x: number;
        y: number;
        phase: "dragging" | "settled";
      }> = [];
      const { promise, resolve } = Promise.withResolvers<typeof trace>();
      let stableFrames = 0;
      let previous: { x: number; y: number } | null = null;
      const sample = () => {
        const selector = `[data-report-dnd-slug="${CSS.escape(slug)}"]`;
        const dragging = document.querySelector<HTMLElement>(
          `${selector}[data-dnd-dragging]`,
        );
        const settled = [...document.querySelectorAll<HTMLElement>(selector)]
          .find((element) => !element.hasAttribute("data-dnd-placeholder"));
        const element = dragging ?? settled;
        if (element) {
          const rect = element.getBoundingClientRect();
          const current = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
          trace.push({
            ...current,
            phase: dragging ? "dragging" : "settled",
          });
          stableFrames = previous &&
              Math.hypot(current.x - previous.x, current.y - previous.y) <= 0.25
            ? stableFrames + 1
            : 0;
          previous = current;
        }
        if (!dragging && settled && stableFrames >= 8) resolve(trace);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      return { promise };
    }, sourceSlug);
    await page.mouse.up();
    expect((await response).status()).toBe(200);
    await expect(
      page.locator(`[data-report-dnd-slug="${sourceSlug}"][data-dnd-dragging]`),
    ).toHaveCount(0);
    const trace = await drop.evaluate(({ promise }) => promise);
    await drop.dispose();
    expect(trace.length).toBeGreaterThan(4);
    const start = trace[0];
    const end = trace.at(-1)!;
    const displacement = Math.hypot(end.x - start.x, end.y - start.y);
    let maxReverseStep = 0;
    if (displacement > 1) {
      const direction = {
        x: (end.x - start.x) / displacement,
        y: (end.y - start.y) / displacement,
      };
      for (let index = 1; index < trace.length; index += 1) {
        const step = {
          x: trace[index].x - trace[index - 1].x,
          y: trace[index].y - trace[index - 1].y,
        };
        maxReverseStep = Math.max(
          maxReverseStep,
          -(step.x * direction.x + step.y * direction.y),
        );
      }
    }
    const lastDraggingIndex = trace.findLastIndex(
      (sample) => sample.phase === "dragging",
    );
    const firstSettledIndex = trace.findIndex(
      (sample, index) =>
        index > lastDraggingIndex && sample.phase === "settled",
    );
    const finalCorrection =
      lastDraggingIndex >= 0 && firstSettledIndex >= 0
        ? Math.hypot(
            trace[firstSettledIndex].x - trace[lastDraggingIndex].x,
            trace[firstSettledIndex].y - trace[lastDraggingIndex].y,
          )
        : 0;
    expect(maxReverseStep).toBeLessThanOrEqual(2);
    expect(finalCorrection).toBeLessThanOrEqual(2);
    if (outcome === "hover") {
      const cardGroup = source.locator(":scope > div").first();
      const reportAction = source.getByText("打开汇报", { exact: true });
      const editAction = source.locator('a[aria-label^="编辑 "]');
      await expect(source).toHaveAttribute(
        "data-report-hover-suppressed",
        "true",
      );
      await expect(cardGroup).not.toHaveClass(/\bgroup\b/);
      await expect(reportAction).toHaveCSS("opacity", "0");
      await expect(editAction).toHaveCSS("opacity", "0");
      await page.mouse.move(point.x + 2, point.y);
      await expect(source).toHaveAttribute(
        "data-report-hover-suppressed",
        "true",
      );
      await page.mouse.move(point.x + 4, point.y);
      await expect(source).not.toHaveAttribute(
        "data-report-hover-suppressed",
        "true",
      );
      await expect(cardGroup).toHaveClass(/\bgroup\b/);
      // 重排后的卡片位置可能与原始 drop point 不再重合，移动到落地卡片
      // 的真实中心后再验证 hover，避免把布局时序误判成样式回归。
      const settledSourceBox = await source.boundingBox();
      expect(settledSourceBox).not.toBeNull();
      await page.mouse.move(
        settledSourceBox!.x + settledSourceBox!.width / 2,
        settledSourceBox!.y + settledSourceBox!.height / 2,
      );
      await expect(reportAction).toHaveCSS("opacity", "1");
      await expect(editAction).toHaveCSS("opacity", "1");
    }
    expect(
      await page
        .locator("[data-report-dnd-slug]:not([data-dnd-placeholder])")
        .evaluateAll((elements) =>
          elements.map((element) =>
            element.getAttribute("data-report-dnd-slug"),
          ),
        ),
    ).toEqual(expectedOrder);
  }

  const today = "2026-09-01";
  const yesterday = "2026-08-30";
  const standalone = fixture.reportSlug;
  const [todayOne, todayTwo, todayThree, yesterdayOne, yesterdayTwo] =
    fixture.dragReports;
  await expect(page.getByText(todayOne.title, { exact: true })).toBeVisible();
  expect(await dayOrder(today)).toEqual([
    todayOne.slug,
    todayTwo.slug,
    todayThree.slug,
  ]);

  // 拖动中 dnd-kit 会保留一个隐藏 placeholder 维持网格位置；它是
  // 引擎内部节点，不得被测试误判成第二张用户可见卡片。
  const firstBox = await page
    .locator(`[data-report-dnd-slug="${todayOne.slug}"]`)
    .boundingBox();
  const secondBox = await page
    .locator(`[data-report-dnd-slug="${todayTwo.slug}"]`)
    .boundingBox();
  expect(firstBox).not.toBeNull();
  expect(secondBox).not.toBeNull();
  await dragToPoint(todayThree.slug, {
    // 模拟用户把卡片拖到第一槽位左侧较远处再松手；归位轨迹只能向右逼近终点，不能越过后回吸。
    x: firstBox!.x - 120,
    y: firstBox!.y + firstBox!.height / 2,
  }, [
    todayThree.slug,
    todayOne.slug,
    todayTwo.slug,
    standalone,
    yesterdayOne.slug,
    yesterdayTwo.slug,
  ], {
    point: {
      x: secondBox!.x + secondBox!.width / 2 + 20,
      y: firstBox!.y + firstBox!.height / 2,
    },
    verify: async () => {
      const sourceSelector = `[data-report-dnd-slug="${todayThree.slug}"]`;
      await expect(
        page.locator(`${sourceSelector}[data-dnd-dragging]`),
      ).toHaveCount(1);
      const placeholder = page.locator(
        `${sourceSelector}[data-dnd-placeholder]`,
      );
      await expect(placeholder).toHaveCount(1);
      await expect(placeholder).toHaveAttribute("aria-hidden", "true");
      await expect(
        page.locator(`${sourceSelector}:not([data-dnd-placeholder])`),
      ).toHaveCount(1);
    },
  });
  await expect.poll(() => dayOrder(today)).toEqual([
    todayThree.slug,
    todayOne.slug,
    todayTwo.slug,
  ]);

  // 筛选只改变可见范围，清空后仍以最近一次落位的顺序继续排序。
  const filter = page.getByRole("textbox", { name: "搜索汇报" });
  await filter.fill(todayOne.slug);
  await filter.press("Enter");
  await expect.poll(() => dayOrder(today)).toEqual([todayOne.slug]);
  await filter.press("Escape");
  await expect.poll(() => dayOrder(today)).toEqual([
    todayThree.slug, todayOne.slug, todayTwo.slug,
  ]);

  // 跨日期同样在拖动中心进入目标卡片后让位，并支持放到第一位。
  const targetBox = await page
    .locator(`[data-report-dnd-slug="${todayThree.slug}"]`)
    .boundingBox();
  expect(targetBox).not.toBeNull();
  await dragToPoint(yesterdayTwo.slug, {
    x: targetBox!.x + targetBox!.width / 2 - 20,
    // 跨组插入以目标卡片垂直中点划分前后，明确进入上半区。
    y: targetBox!.y + targetBox!.height / 4,
  }, [
    yesterdayTwo.slug,
    todayThree.slug,
    todayOne.slug,
    todayTwo.slug,
    standalone,
    yesterdayOne.slug,
  ], undefined, "hover");
  await expect.poll(() => dayOrder(today)).toEqual([
    yesterdayTwo.slug,
    todayThree.slug,
    todayOne.slug,
    todayTwo.slug,
  ]);
  await expect(
    page
      .locator(`[data-report-dnd-slug="${yesterdayTwo.slug}"]`)
      .getByText(today, { exact: true }),
  ).toBeVisible();
  expect(await dayOrder(yesterday)).toEqual([yesterdayOne.slug]);

  // 模拟另一标签页先提交，真实 409 应触发刷新并恢复数据库中的顺序。
  await db.query("UPDATE reports SET sort_order = 99 WHERE user_id = $1 AND slug = $2", [
    fixture.userId, yesterdayTwo.slug,
  ]);
  await dragToPoint(todayOne.slug, {
    x: firstBox!.x - 120,
    y: firstBox!.y + firstBox!.height / 2,
  }, [
    todayOne.slug, yesterdayTwo.slug, todayThree.slug, todayTwo.slug, standalone, yesterdayOne.slug,
  ], undefined, "conflict");
  const saveErrorNotice = page.locator("[data-sonner-toast]");
  await expect(saveErrorNotice).toContainText(
    "排序保存失败，已重新同步汇报顺序",
  );
  expect(await dayOrder(today)).toEqual([
    todayThree.slug, todayOne.slug, todayTwo.slug, yesterdayTwo.slug,
  ]);
  await expect(saveErrorNotice).toHaveCSS("min-height", "56px");
  await expect(saveErrorNotice).toHaveCSS("border-radius", "16px");
  await expect(saveErrorNotice).toHaveCSS(
    "background-color",
    "color(srgb 0.976471 0.976471 0.984314 / 0.95)",
  );
  await expect(saveErrorNotice.locator("[data-close-button]")).toHaveCount(0);

  const signOut = await page.evaluate(async () => {
    const response = await fetch("/api/auth/end-session", { method: "POST" });
    return response.status;
  });
  expect(signOut).toBe(200);
});

test("手机 Safari 可区分页面滑动与整卡长按拖动", async ({ browser }, testInfo) => {
  test.skip(
    testInfo.project.name !== "webkit",
    "手机触摸回归只需在 WebKit 执行一次",
  );

  const context = await browser.newContext({
    ...devices["iPhone 13"],
    baseURL: String(testInfo.project.use.baseURL),
  });
  const page = await context.newPage();

  try {
    await page.goto("/");
    await expect(page.getByTestId("auth-form")).toHaveAttribute(
      "data-hydrated",
      "true",
    );
    await page.getByLabel("邮箱").fill(fixture.email);
    await page.getByLabel("密码", { exact: true }).fill(fixture.password);
    await page
      .locator("form")
      .getByRole("button", { name: "登录", exact: true })
      .click();
    await expect(page).toHaveURL(/\/home$/);

    await page.clock.install();
    const sourceSlug = fixture.dragReports[0].slug;
    const sourceSelector = `[data-report-dnd-slug="${sourceSlug}"]`;
    const source = page.locator(sourceSelector).first();
    const cardShell = source.locator(":scope > div").first();
    const cardSurface = source.locator(":scope > div > a").first();
    const sourceBox = await source.boundingBox();
    expect(sourceBox).not.toBeNull();
    await expect(cardSurface).toHaveClass(/\breport-card-touch-activator\b/);
    const restingAppearance = await cardShell.evaluate((element) => {
      const style = getComputedStyle(element, "::before");
      return {
        top: style.top,
        right: style.right,
        bottom: style.bottom,
        left: style.left,
        borderColor: style.borderColor,
        boxShadow: style.boxShadow,
      };
    });

    const start = {
      x: sourceBox!.x + sourceBox!.width / 2,
      y: sourceBox!.y + sourceBox!.height / 2,
    };
    async function dispatchTouch(
      type: "touchstart" | "touchmove" | "touchend",
      point: { x: number; y: number },
    ) {
      await page.evaluate(
        ({ selector, eventType, position }) => {
          const target = document.querySelector<HTMLElement>(selector);
          if (!target) throw new Error("touch target is missing");
          const touch = {
            identifier: 7,
            target,
            clientX: position.x,
            clientY: position.y,
            pageX: position.x + window.scrollX,
            pageY: position.y + window.scrollY,
            screenX: position.x,
            screenY: position.y,
          } as unknown as Touch;
          const touchList = (items: Touch[]) => {
            const list = items as Touch[] & {
              item(index: number): Touch | null;
            };
            list.item = (index) => list[index] ?? null;
            return list as unknown as TouchList;
          };
          const ended = eventType === "touchend";
          const touchEvent = new Event(eventType, {
            bubbles: true,
            cancelable: true,
            composed: true,
          });
          Object.defineProperties(touchEvent, {
            touches: { value: touchList(ended ? [] : [touch]) },
            targetTouches: { value: touchList(ended ? [] : [touch]) },
            changedTouches: { value: touchList([touch]) },
          });
          target.dispatchEvent(touchEvent);
        },
        { selector: `${sourceSelector} > div > a`, eventType: type, position: point },
      );
    }

    // 长按成立前的明显移动应取消拖拽，让真实设备继续执行页面滚动。
    await dispatchTouch("touchstart", start);
    await expect(source).toHaveAttribute("data-report-touch-state", "pressing");
    const pressingAppearance = await cardShell.evaluate(async (element) => {
      while (Number.parseFloat(getComputedStyle(element, "::before").top) >= 0 &&
        element.closest("[data-report-touch-state=pressing]")) {
        await new Promise(requestAnimationFrame);
      }
      const surfaceStyle = getComputedStyle(element, "::before");
      const contentStyle = getComputedStyle(
        element.querySelector("a")!,
      );
      return {
        top: Number.parseFloat(surfaceStyle.top),
        right: Number.parseFloat(surfaceStyle.right),
        bottom: Number.parseFloat(surfaceStyle.bottom),
        left: Number.parseFloat(surfaceStyle.left),
        borderColor: surfaceStyle.borderColor,
        boxShadow: surfaceStyle.boxShadow,
        transform: contentStyle.transform,
      };
    });
    expect(pressingAppearance.transform).toBe("none");
    expect(pressingAppearance.top).toBeLessThan(0);
    expect(pressingAppearance.right).toBeLessThan(0);
    expect(pressingAppearance.bottom).toBeLessThan(0);
    expect(pressingAppearance.left).toBeLessThan(0);
    expect(pressingAppearance.borderColor).toBe(restingAppearance.borderColor);
    expect(pressingAppearance.boxShadow).not.toBe(
      restingAppearance.boxShadow,
    );
    await dispatchTouch("touchmove", { x: start.x, y: start.y + 20 });
    await expect(source).not.toHaveAttribute("data-report-touch-state");
    await page.clock.fastForward(300);
    await expect(page.locator(`${sourceSelector}[data-dnd-dragging]`)).toHaveCount(0);
    await dispatchTouch("touchend", { x: start.x, y: start.y + 20 });

    // 稳定长按后进入拖拽，表面保持同一放大终态，内容不做位图缩放。
    await dispatchTouch("touchstart", start);
    const dragging = page.locator(`${sourceSelector}[data-dnd-dragging]`);
    await expect(dragging).toBeVisible();
    await expect(dragging).toHaveAttribute("data-report-touch-state", "dragging");
    await expect(cardSurface).toHaveCSS("transform", "none");
    const draggingAppearance = await cardShell.evaluate((element) => {
      const style = getComputedStyle(element, "::before");
      return {
        top: style.top,
        right: style.right,
        bottom: style.bottom,
        left: style.left,
        borderColor: style.borderColor,
        boxShadow: style.boxShadow,
      };
    });
    expect(draggingAppearance).toEqual(expect.objectContaining({
      top: "-3px",
      right: "-3px",
      bottom: "-3px",
      left: "-3px",
      borderColor: restingAppearance.borderColor,
    }));
    expect(draggingAppearance.boxShadow).not.toBe(
      restingAppearance.boxShadow,
    );
    const draggingBox = await dragging.boundingBox();
    expect(draggingBox).not.toBeNull();
    expect(Math.abs(draggingBox!.width - sourceBox!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(draggingBox!.height - sourceBox!.height)).toBeLessThanOrEqual(1);
    await dispatchTouch("touchmove", { x: start.x + 20, y: start.y });
    const touchDrop = await page.evaluateHandle((selector) => {
      const trace: Array<{
        phase: "dragging" | "dropping" | "settled";
        left: number;
        surfaceTop: number;
        surfaceShadow: string;
      }> = [];
      const { promise, resolve } = Promise.withResolvers<typeof trace>();
      const sample = () => {
        const moving = document.querySelector<HTMLElement>(
          `${selector}[data-dnd-dragging], ${selector}[data-dnd-dropping]`,
        );
        const settled = [...document.querySelectorAll<HTMLElement>(selector)]
          .find((element) => !element.hasAttribute("data-dnd-placeholder"));
        const element = moving ?? settled;
        const shell = element?.querySelector<HTMLElement>(
          ".report-card-touch-shell",
        );
        if (element && shell) {
          trace.push({
            phase: element.hasAttribute("data-dnd-dropping")
              ? "dropping"
              : element.hasAttribute("data-dnd-dragging")
                ? "dragging"
                : "settled",
            left: element.getBoundingClientRect().left,
            surfaceTop: Number.parseFloat(
              getComputedStyle(shell, "::before").top,
            ),
            surfaceShadow: getComputedStyle(shell, "::before").boxShadow,
          });
        }
        if (!moving && shell && trace.at(-1)?.surfaceTop === 0) resolve(trace);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      return { promise };
    }, sourceSelector);
    await dispatchTouch("touchend", { x: start.x + 20, y: start.y });
    await expect(dragging).toHaveCount(0);
    const dropTrace = await touchDrop.evaluate(({ promise }) => promise);
    await touchDrop.dispose();
    const settledSample = dropTrace.findLast(
      (sample) => sample.phase === "settled",
    );
    expect(settledSample).toBeDefined();
    expect(settledSample!.surfaceTop).toBe(0);
    expect(settledSample!.surfaceShadow).toBe(restingAppearance.boxShadow);
    const simultaneousLanding = dropTrace.find(
      (sample) =>
        sample.phase === "dropping" &&
        sample.surfaceTop > -2.8 &&
        Math.abs(sample.left - settledSample!.left) > 1,
    );
    expect(simultaneousLanding).toBeDefined();
    expect(simultaneousLanding!.surfaceShadow).not.toBe(
      draggingAppearance.boxShadow,
    );
    await expect(page).toHaveURL(/\/home$/);
  } finally {
    // 关闭 context 不会撤销服务端 session；主动退出，避免污染后续用例
    // 对当前用户会话数量的断言。
    if (!page.isClosed()) {
      await page
        .evaluate(async () => {
          await fetch("/api/auth/end-session", { method: "POST" });
        })
        .catch(() => undefined);
    }
    await context.close();
  }
});

test("密码登录、重新验证与分享弹窗交互保持稳定", async ({ page, browser }, testInfo) => {
  const bypassAttempt = await page.request.post("/api/auth/sign-in/email-otp", {
    data: {
      email: `closed-registration-${randomUUID()}@example.test`,
      otp: "000000",
    },
  });
  expect(bypassAttempt.status()).toBe(403);
  const guestBypass = await page.request.post("/api/auth/sign-in/anonymous", {
    data: {},
  });
  expect(guestBypass.status()).toBe(403);
  const passwordBypass = await page.request.post("/api/auth/sign-in/email", {
    data: { email: fixture.email, password: fixture.password },
  });
  expect(passwordBypass.status()).toBe(403);
  const signUpBypass = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Bypass",
      email: `native-signup-${randomUUID()}@example.test`,
      password: fixture.password,
    },
  });
  expect(signUpBypass.status()).toBe(403);
  const setPasswordBypass = await page.request.post("/api/auth/set-password", {
    data: { newPassword: fixture.password },
  });
  // 部分 Better Auth 版本把 set-password 保持为仅服务端并返回 404；
  // 若其注册为 HTTP 路由，我们的内部 proof 门会返回 403。
  expect([403, 404]).toContain(setPasswordBypass.status());
  const signOutBypass = await page.request.post("/api/auth/sign-out", {
    data: {},
  });
  expect(signOutBypass.status()).toBe(403);

  await page.goto("/forgot");
  await expect(page.getByPlaceholder("邮箱")).not.toBeFocused();
  await page.goto("/reset?token=e2e-invalid-token");
  await expect(page.locator('input[autocomplete="new-password"]').first()).not.toBeFocused();

  await page.goto("/");
  await expect(page.getByTestId("auth-form")).toHaveAttribute("data-hydrated", "true");
  let loginSubmissions = 0;
  page.on("request", (request) => {
    const requestUrl = new URL(request.url());
    if (request.method() === "POST" && requestUrl.pathname === "/") {
      loginSubmissions += 1;
    }
  });
  const loginEmail = page.getByLabel("邮箱");
  await expect(loginEmail).not.toBeFocused();
  await loginEmail.fill(fixture.email);
  await page.getByLabel("密码", { exact: true }).fill(fixture.password);
  await page.locator("form").getByRole("button", { name: "登录", exact: true }).click();

  await expect(page).toHaveURL(/\/home$/);
  expect(loginSubmissions).toBe(1);
  await expect(page.getByRole("link", { name: "系统管理" })).toHaveCount(0);
  await checkFirstLayout(page, "/admin", "h1");
  await expect(page.getByRole("heading", { name: "管理后台" })).toBeVisible();
  await page.goto("/home");
  await page.getByRole("link", { name: "用户中心" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { name: "个人资料" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "邀请注册" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "系统管理" })).toBeVisible();
  await page
    .locator(".settings-row", { has: page.getByRole("heading", { name: "登录密码" }) })
    .getByRole("button", { name: "修改" })
    .click();
  const passwordModal = page.locator(".security-modal");
  await expect(passwordModal).toBeVisible();
  await waitForMotion(passwordModal);
  const passwordModalSize = await passwordModal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  await expect(passwordModal.getByRole("button", {name:"当前密码"})).toHaveAttribute("aria-pressed", "true");
  await expect(passwordModal.getByLabel("当前密码", {exact:true})).toBeVisible();
  await waitForMotion(passwordModal);
  expect(
    await passwordModal.evaluate((element) => ({
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
    })),
  ).toEqual(passwordModalSize);
  await passwordModal
    .locator('input[autocomplete="current-password"]')
    .fill(fixture.password);
  await page.getByRole("button", { name: "验证身份" }).click();
  await expect(
    passwordModal.getByLabel("设置新密码"),
  ).toBeVisible();
  const newPasswordInputs = passwordModal.locator(
    'input[autocomplete="new-password"]',
  );
  const confirmPasswordTopBefore = await newPasswordInputs
    .nth(1)
    .evaluate((element) => element.getBoundingClientRect().top);
  await newPasswordInputs.first().fill("A");
  await expect(page.getByText("密码强度：弱", { exact: true })).toBeVisible();
  expect(
    await newPasswordInputs
      .nth(1)
      .evaluate((element) => element.getBoundingClientRect().top),
  ).toBe(confirmPasswordTopBefore);
  await newPasswordInputs.first().fill("");
  await page.getByRole("button", { name: "返回验证" }).click();
  await page.getByRole("button", { name: /邮箱验证码/ }).click();
  await expect(passwordModal.getByLabel("验证码", { exact: true })).toBeVisible();
  await waitForMotion(passwordModal);
  expect(
    await passwordModal.evaluate((element) => ({
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
    })),
  ).toEqual(passwordModalSize);
  await page.getByRole("button", { name: "关闭" }).click();

  await page.route("**/api/account/email/verify-old", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, emailChangeToken: "e2e-email-change-token" }),
    });
  });
  await page
    .locator(".settings-row", { has: page.getByRole("heading", { name: "登录邮箱" }) })
    .getByRole("button", { name: "修改" })
    .click();
  const emailModal = page.locator(".security-modal");
  await expect(emailModal).toBeVisible();
  await waitForMotion(emailModal);
  const emailModalSize = await emailModal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  await page.route("**/api/account/email/verify-old", (route) =>
    route.fulfill({ json: { success: true } }), { times: 1 });
  const oldCode = emailModal.getByLabel("当前邮箱验证码", { exact: true });
  await oldCode.fill("123456");
  await expect(emailModal.getByText("验证失败", { exact: true })).toBeVisible();
  await expect(oldCode).toHaveValue("");
  await oldCode.fill("123456");
  await expect(
    page.getByText("设置新的登录邮箱", { exact: true }),
  ).toBeVisible();
  await waitForMotion(emailModal);
  expect(
    await emailModal.evaluate((element) => ({
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
    })),
  ).toEqual(emailModalSize);
  await page.getByRole("button", { name: "关闭" }).click();
  await page.unroute("**/api/account/email/verify-old");

  const apiTokenRow = page.locator(".settings-row", {
    has: page.getByRole("heading", { name: "API 令牌" }),
  });
  await apiTokenRow.getByRole("button", { name: /创建|管理/ }).click();
  await page.getByRole("button", { name: "新建令牌" }).click();
  const apiTokenModal = page.locator(".security-modal");
  const apiToken = apiTokenModal.locator("code").filter({ hasText: /^pat_v1_/ }).first();
  await expect(apiToken).toBeVisible();
  const apiTokenText = await apiToken.textContent();
  await page.getByRole("button", { name: "关闭" }).click();
  await page.reload();
  const copyTokenButton = apiTokenRow.locator('[data-copy-variant="icon"]');
  await expect(copyTokenButton).toHaveAccessibleName("复制 API 令牌");
  // 在页面内校验实际写入值，避免把测试令牌和邀请链接写入系统剪贴板。
  const expectClipboardWrite = (expected: string) =>
    page.evaluate((expected) => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value: string) => {
            if (value !== expected) throw new Error("复制内容不匹配");
          },
        },
      });
    }, expected);
  await expectClipboardWrite(apiTokenText!);
  await copyTokenButton.click();
  await expect(copyTokenButton).toHaveAttribute("data-copy-state", "copied");
  await expect(copyTokenButton).toHaveCSS("color", "rgb(25, 128, 71)");
  await expect(copyTokenButton).toHaveAccessibleName("令牌已复制");
  await apiTokenRow.getByRole("button", { name: "管理" }).click();
  await page.getByRole("button", { name: "显示令牌" }).click();
  await expect(
    page.locator(".security-modal code").filter({ hasText: apiTokenText ?? "" }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "关闭" }).click();

  await page.getByRole("link", { name: "查看邀请" }).click();
  await expect(page).toHaveURL(/\/account\/invitations$/);
  await expect(page.getByRole("heading", { name: "邀请注册" })).toBeVisible();
  await page.getByRole("button", { name: "生成" }).click();
  const inviteCode = page.locator("code").filter({ hasText: /^[0-9A-Z]{6}$/ }).first();
  await expect(inviteCode).toBeVisible();
  const inviteCodeText = await inviteCode.textContent();
  await expect(page.getByText("0 人", { exact: true })).toBeVisible();
  await expect(page.getByText("正常使用", { exact: true })).toBeVisible();
  const rotate = page.getByRole("button", { name: "更换", exact: true });
  const release = Promise.withResolvers<void>();
  await page.route("**/api/account/invites", async (route) => {
    await release.promise;
    await route.fulfill({ status: 503, json: { error: "未更换" } });
  }, { times: 1 });
  const checkButton = await trackBounds(rotate);
  await rotate.click();
  try {
    await expect(page.getByRole("button", { name: "处理中…" })).toBeDisabled();
  } finally {
    release.resolve();
  }
  await expect(rotate).toBeEnabled();
  await checkButton();
  await page.getByRole("link", { name: "返回", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.reload();
  const invitationRow = page.locator(".settings-row", {
    has: page.getByRole("heading", { name: "邀请注册" }),
  });
  await expect(
    invitationRow.locator("code").filter({ hasText: inviteCodeText ?? "" }).first(),
  ).toBeVisible();
  const copyInviteButton = invitationRow.locator('[data-copy-variant="icon"]');
  await expectClipboardWrite(new URL("/?mode=signup#invite=" + inviteCodeText, page.url()).href);
  await copyInviteButton.click();
  await expect(copyInviteButton).toHaveAttribute("data-copy-state", "copied");
  await expect(copyInviteButton).toHaveCSS("color", "rgb(25, 128, 71)");
  await expect(copyInviteButton).toHaveAccessibleName("邀请链接已复制");
  const registrationToggle = page.getByRole("switch", {
    name: "允许用户注册",
  });
  await expect(registrationToggle).not.toBeFocused();
  const registrationToggleBox = await registrationToggle.boundingBox();
  expect(registrationToggleBox).toMatchObject({ width: 50, height: 34 });
  if ((await registrationToggle.getAttribute("aria-checked")) !== "true") {
    await registrationToggle.click();
    await expect(registrationToggle).toHaveAttribute("aria-checked", "true");
  }
  await waitForMotion(registrationToggle);
  const registrationTrack = registrationToggle.locator("span").first();
  const registrationThumb = registrationTrack.locator("span");
  const registrationTrackBox = await registrationTrack.boundingBox();
  const registrationThumbBox = await registrationThumb.boundingBox();
  expect(registrationTrackBox).toMatchObject({ width: 38, height: 22 });
  expect(registrationThumbBox).not.toBeNull();
  expect(registrationThumbBox!.x).toBe(registrationTrackBox!.x + 18);
  expect(registrationThumbBox!.x + registrationThumbBox!.width).toBe(
    registrationTrackBox!.x + registrationTrackBox!.width - 2,
  );
  const inviteContext = await browser.newContext();
  const invitePage = await inviteContext.newPage();
  await invitePage.goto(
    `${new URL(page.url()).origin}/#invite=${inviteCodeText}`,
  );
  const lockedInvite = invitePage.getByLabel("邀请码（已自动填入）");
  await expect(lockedInvite).toHaveValue(inviteCodeText ?? "");
  await expect(lockedInvite).toHaveAttribute("readonly", "");
  await inviteContext.close();
  await page.goto("/home");
  await page.goto(`/view/${fixture.reportSlug}`);
  const embeddedReport = page.frameLocator(`iframe[title="${fixture.reportTitle}"]`);
  await embeddedReport.locator("body").evaluate(() => {
    window.parent.postMessage(
      {
        __reportV1HeaderAction: {
          bridgeToken: "forged",
          action: "share",
        },
      },
      "*",
    );
  });
  await expect(page.getByRole("tabpanel", { name: "分享面板" })).toHaveCount(0);
  await embeddedReport.getByRole("button", { name: "分享" }).click();
  await expect(page.getByRole("tabpanel", { name: "分享面板" })).toBeVisible();
  const shareModal = page.locator(".security-modal");
  const shareModalClose = page.getByRole("button", { name: "关闭" });
  await expect(shareModal).toBeFocused();
  await expect(shareModalClose).not.toBeFocused();
  await expect(shareModalClose).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Tab");
  await expect(shareModalClose).toBeFocused();
  await expect(shareModalClose).toHaveCSS("outline-style", "solid");
  await shareModalClose.click();
  await page.goto("/home");

  const before = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
    [fixture.userId],
  );
  expect(Number(before.rows[0]?.count)).toBe(1);

  for (const [path, body] of [
    ["/api/auth/change-password", { currentPassword: fixture.password, newPassword: fixture.password }],
    ["/api/auth/change-email", { newEmail: `changed-${randomUUID()}@example.test` }],
    ["/api/auth/delete-user", { password: fixture.password }],
  ] as const) {
    const nativeMutation = await page.evaluate(
      async ({ path, body }) => {
        const response = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        return response.status;
      },
      { path, body },
    );
    expect(nativeMutation).toBe(403);
  }

  const verification = await page.evaluate(async (password) => {
    const response = await fetch("/api/account/password/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "password", password }),
    });
    return { status: response.status, body: await response.json() };
  }, fixture.password);
  expect(verification.status).toBe(200);
  expect(verification.body).toMatchObject({ success: true });

  const after = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
    [fixture.userId],
  );
  expect(Number(after.rows[0]?.count)).toBe(1);

  await page.getByRole("button", { name: `分享 ${fixture.reportTitle}` }).click();
  const modal = page.locator(".security-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "分享面板" })).toBeVisible();
  await waitForMotion(modal);
  const boardSize = await modal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  const indicator = page.getByTestId("share-tab-indicator");
  const boardTab = page.getByRole("tab", { name: "分享面板" });
  const linkTab = page.getByRole("tab", { name: "分享链接" });
  await expect(page.getByRole("tablist", { name: "分享方式" })).toHaveCSS("height", "36px");
  await expect(boardTab).toHaveCSS("height", "30px");
  await expect(boardTab).toHaveCSS("font-weight", "600");
  await expect(linkTab).toHaveCSS("font-weight", "500");

  await page.getByLabel("面板名称").fill("带密码的测试面板");
  const boardProtection = page.getByRole("switch", { name: "无需提取码" });
  const [boardNameBox, boardProtectionBox] = await Promise.all([
    page.getByLabel("面板名称").boundingBox(),
    boardProtection.boundingBox(),
  ]);
  expect(boardProtectionBox!.x).toBeGreaterThan(boardNameBox!.x);
  const boardProtectionControl = page.getByTestId("share-passcode-control");
  const protectionBorderBefore = await boardProtectionControl.evaluate(
    (element) => getComputedStyle(element).borderColor,
  );
  await boardProtection.click();
  const protectionBorderAfter = await boardProtectionControl.evaluate(
    (element) => getComputedStyle(element).borderColor,
  );
  expect(protectionBorderAfter).toBe(protectionBorderBefore);
  expect(protectionBorderAfter).not.toBe("rgb(0, 113, 227)");
  await expect(page.getByTestId("share-passcode-toggle-track")).toHaveCSS(
    "background-color",
    "rgb(52, 199, 89)",
  );
  await page.getByRole("button", { name: "新建并加入" }).click();
  const createdBoardRow = modal.getByRole("listitem").filter({ hasText: "带密码的测试面板" });
  await expect(createdBoardRow).toBeVisible();
  const protectedBoard = await db.query<{
    password_hash: string | null;
    password_enc: string | null;
    token_enc: string | null;
  }>(
    `SELECT password_hash, password_enc, token_enc FROM share_boards WHERE user_id = $1 AND title = $2`,
    [fixture.userId, "带密码的测试面板"],
  );
  expect(protectedBoard.rows[0]?.password_hash).toBeTruthy();
  expect(protectedBoard.rows[0]?.password_enc).toBeTruthy();
  const boardPasscode = decryptSharePasscode(protectedBoard.rows[0]!.password_enc!);
  const boardToken = decryptShareToken(protectedBoard.rows[0]!.token_enc!);
  expect(boardPasscode).toMatch(/^[A-Z0-9]{4}$/);
  const boardUrl = `${new URL(page.url()).origin}/board/${boardToken}#pwd=${boardPasscode}`;
  await expectClipboardWrite(boardUrl);
  await createdBoardRow.getByRole("button", { name: "复制链接" }).click();
  await expect(createdBoardRow.getByRole("button", { name: "已复制" })).toBeVisible();
  const boardSizeAfterCreate = await modal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  expect(boardSizeAfterCreate).toEqual(boardSize);

  await linkTab.click();
  await expect(page.getByRole("tabpanel", { name: "分享链接" })).toBeVisible();
  await expect(linkTab).toHaveAttribute("aria-selected", "true");
  await expect(linkTab).toHaveCSS("font-weight", "600");
  await expect(boardTab).toHaveCSS("font-weight", "500");
  await expect(indicator).toHaveAttribute(
    "style",
    /transform: translateX\(100%\)/,
  );
  const linkProtection = page.getByRole("switch", { name: "无需提取码" });
  const [expiryBox, linkProtectionBox] = await Promise.all([
    page.getByLabel("有效期").boundingBox(),
    linkProtection.boundingBox(),
  ]);
  expect(linkProtectionBox!.x).toBeGreaterThan(expiryBox!.x);
  await linkProtection.click();
  await expect(page.getByTestId("share-passcode-toggle-track")).toHaveCSS(
    "background-color",
    "rgb(52, 199, 89)",
  );
  await page.getByRole("button", { name: "生成链接" }).click();
  const createdShareRow = modal.getByRole("listitem");
  await expect(createdShareRow).toHaveCount(1);
  const protectedShare = await db.query<{
    password_enc: string | null;
    token_enc: string | null;
  }>(
    `SELECT password_enc, token_enc FROM report_shares WHERE report_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [fixture.reportId],
  );
  const sharePasscode = decryptSharePasscode(protectedShare.rows[0]!.password_enc!);
  let shareToken = decryptShareToken(protectedShare.rows[0]!.token_enc!);
  expect(sharePasscode).toMatch(/^[A-Z0-9]{4}$/);
  await expectClipboardWrite(`${new URL(page.url()).origin}/share/${shareToken}#pwd=${sharePasscode}`);
  await createdShareRow.getByRole("button", { name: "复制链接" }).click();
  await expect(createdShareRow.getByRole("button", { name: "已复制" })).toBeVisible();
  const linkSize = await modal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  expect(linkSize).toEqual(boardSize);
  await expect(modal).toHaveCSS("border-radius", "22px");
  await page.screenshot({ path: testInfo.outputPath("share-modal-radius.png") });

  await page.getByRole("tab", { name: "分享面板" }).click();
  const boardSizeAgain = await modal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  expect(boardSizeAgain).toEqual(boardSize);

  await page.goto("/account/shared");
  const management = page.getByRole("tablist", { name: "分享方式" });
  const managedBoards = management.getByRole("tab", { name: "分享面板" });
  const managedLinks = management.getByRole("tab", { name: "分享链接" });
  await expect(managedBoards).toHaveAttribute("aria-selected", "true");
  await managedBoards.press("ArrowRight");
  await expect(managedLinks).toBeFocused();
  await expect(managedLinks).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "分享链接" })).toBeVisible();
  await expect(page.locator("table")).toHaveCount(0);
  const shareLinksGrid = page.locator("[data-share-links-grid]");
  await expect(shareLinksGrid).toBeVisible();
  expect(
    await shareLinksGrid.evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns.split(" ").length,
    ),
  ).toBe(1);
  const managedShareLink = page
    .locator("[data-share-link-card]")
    .filter({ hasText: fixture.reportTitle })
    .first();
  await expect(managedShareLink).toBeVisible();
  const managedShareItem = managedShareLink.locator("[data-share-item]").first();
  const copyShareLink = managedShareItem.locator(
    '[data-copy-variant="pill"]',
  );
  const more = managedShareItem.getByRole("button", { name: "更多链接操作" });
  const [copyShareBox, moreBox] = await Promise.all([copyShareLink.boundingBox(), more.boundingBox()]);
  await expect(copyShareLink).toHaveText("复制链接");
  expect(copyShareBox!.height).toBe(moreBox!.height);
  expect(moreBox!.x - (copyShareBox!.x + copyShareBox!.width)).toBeCloseTo(8, 0);
  await expect(managedShareLink).toHaveCSS("border-radius", "22px");
  await more.click();
  await page.getByRole("menuitem", { name: "分享设置" }).click();
  const shareSettingsModal = page.locator(".security-modal");
  await expect(shareSettingsModal).toBeVisible();
  const shareSettingsSize = await shareSettingsModal.evaluate((element) => ({
    width: (element as HTMLElement).offsetWidth,
    height: (element as HTMLElement).offsetHeight,
  }));
  const rotateShareLink = shareSettingsModal.getByRole("button", { name: "更换链接" });
  await expect(rotateShareLink).toBeVisible();
  const rotatedResponse = page.waitForResponse((response) => response.url().includes("/api/shares/") && response.url().endsWith("/rotate-token"));
  await rotateShareLink.click();
  await page.getByRole('button',{name:'确认更换'}).click();
  const rotated = await rotatedResponse;
  expect(rotated.status()).toBe(200);
  const newToken = (await rotated.json()).token as string;
  expect(newToken).toMatch(/^[a-z0-9]{8}$/);
  expect(newToken).not.toBe(shareToken);
  shareToken = newToken;
  await expect(rotateShareLink).toHaveText("更换链接");
  expect(
    await shareSettingsModal.evaluate((element) => ({
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
    })),
  ).toEqual(shareSettingsSize);
  await page.keyboard.press("Escape");
  await expect(shareSettingsModal).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("sharing-radius.png"), fullPage: true });

  await managedBoards.click();
  const managedBoard = page.locator("article").filter({ hasText: "带密码的测试面板" });
  const addBoardReport = managedBoard.getByRole("button", { name: /添加汇报/ });
  const copyBoardLink = managedBoard.locator('[data-copy-variant="pill"]');
  const moreBoardActions = managedBoard.getByRole("button", { name: /更多面板操作/ });
  await expect(copyBoardLink).toHaveAccessibleName("复制链接");
  const [addBox, copyBox, moreBoardBox] = await Promise.all([
    addBoardReport.boundingBox(),
    copyBoardLink.boundingBox(),
    moreBoardActions.boundingBox(),
  ]);
  expect(copyBox!.x).toBeGreaterThan(addBox!.x);
  expect(moreBoardBox!.x).toBeGreaterThan(copyBox!.x);
  expect(Math.abs(addBox!.y - copyBox!.y)).toBeLessThan(1);
  expect(Math.abs(moreBoardBox!.y - copyBox!.y)).toBeLessThan(1);
  expect(addBox!.height).toBe(copyBox!.height);
  expect(moreBoardBox!.height).toBe(copyBox!.height);
  expect(addBox!.width).toBe(copyBox!.width);
  expect(copyBox!.x - (addBox!.x + addBox!.width)).toBeCloseTo(8, 0);
  expect(moreBoardBox!.x - (copyBox!.x + copyBox!.width)).toBeCloseTo(8, 0);
  await moreBoardActions.click();
  await expect(page.getByRole("menuitem", { name: "打开面板" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "面板设置" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "删除面板" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expectClipboardWrite(boardUrl);
  await copyBoardLink.click();
  await expect(copyBoardLink).toHaveText("已复制");
  await expect(copyBoardLink).toHaveCSS("background-color", "rgb(234, 249, 238)");
  await expect(copyBoardLink).toHaveCSS("color", "rgb(25, 128, 71)");
  expect(await copyBoardLink.boundingBox()).toEqual(copyBox);

  const mobileContext = await browser.newContext({
    ...devices["iPhone 13"],
    baseURL: new URL(page.url()).origin,
    storageState: await page.context().storageState(),
  });
  const mobilePage = await mobileContext.newPage();
  try {
    await mobilePage.goto("/account/shared");
    await mobilePage.getByRole("tab", { name: "分享链接" }).click();
    const mobileShareLinksGrid = mobilePage.locator("[data-share-links-grid]");
    expect(
      await mobileShareLinksGrid.evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(" ").length,
      ),
    ).toBe(1);
    const mobileShareCard = mobilePage
      .locator("[data-share-link-card]")
      .first();
    const mobileShareCardBox = await mobileShareCard.boundingBox();
    expect(mobileShareCardBox).not.toBeNull();
    await expect(mobileShareCard).toHaveCSS("border-radius", "22px");
    expect(mobileShareCardBox!.x).toBeGreaterThanOrEqual(16);
    expect(mobileShareCardBox!.width).toBeLessThanOrEqual(358);

    await mobilePage.goto("/new-report");
    const projectGrid = mobilePage.locator(".project-grid");
    const projectCards = projectGrid.locator(".project-card");
    await expect(projectCards).toHaveCount(4);
    expect(
      await projectGrid.evaluate(
        (element) => getComputedStyle(element).gridTemplateColumns.split(" ").length,
      ),
    ).toBe(1);
    const projectCardBoxes = await projectCards.evaluateAll((cards) =>
      cards.map((card) => {
        const box = card.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width };
      }),
    );
    for (let index = 1; index < projectCardBoxes.length; index += 1) {
      expect(projectCardBoxes[index].x).toBe(projectCardBoxes[0].x);
      expect(projectCardBoxes[index].width).toBe(projectCardBoxes[0].width);
      expect(projectCardBoxes[index].y).toBeGreaterThan(
        projectCardBoxes[index - 1].y,
      );
    }
  } finally {
    await mobileContext.close();
  }

  // 已登录的属主打开自己的受保护分享时直接进入，不计作外部访客。
  await page.goto(`/board/${boardToken}`);
  await expect(page.getByRole("heading", { name: "带密码的测试面板" })).toBeVisible();
  await expect(page.getByPlaceholder("4 位提取码")).toBeHidden();
  await page.goto(`/share/${shareToken}`);
  await expect(
    page
      .frameLocator(`iframe[title="${fixture.reportTitle}"]`)
      .getByRole("heading", { name: fixture.reportTitle }),
  ).toBeVisible();
  await expect(page.getByPlaceholder("4 位提取码")).toBeHidden();

  // 未登录访问者从自带提取码的链接进入时自动解锁，fragment 随即清除。
  const visitorBrowser = page.context().browser();
  expect(visitorBrowser).not.toBeNull();
  const visitorContext = await visitorBrowser!.newContext();
  const visitor = await visitorContext.newPage();
  const origin = new URL(page.url()).origin;
  const unlocking = Promise.withResolvers<void>();
  const allowUnlock = Promise.withResolvers<void>();
  await visitor.route("**/api/share-board/*/unlock", async (route) => {
    unlocking.resolve();
    await allowUnlock.promise;
    await route.continue();
  }, { times: 1 });
  await visitor.goto(`${origin}/board/${boardToken}#pwd=${boardPasscode}`);
  await unlocking.promise;
  try {
    await expect(visitor.getByText("正在验证分享链接…")).toBeVisible();
    await expect(visitor.getByPlaceholder("4 位提取码")).toBeHidden();
    expect(new URL(visitor.url()).hash).toBe("");
  } finally {
    allowUnlock.resolve();
  }
  await expect(visitor.locator(".status-card")).toHaveCount(0);
  await expect(visitor.getByRole("heading", { name: "带密码的测试面板" })).toBeVisible();
  await expect(visitor.getByPlaceholder("4 位提取码")).toBeHidden();
  expect(new URL(visitor.url()).hash).toBe("");
  await visitor.goto(`${origin}/share/${shareToken}#pwd=${sharePasscode}`);
  await expect(
    visitor
      .frameLocator(`iframe[title="${fixture.reportTitle}"]`)
      .getByRole("heading", { name: fixture.reportTitle }),
  ).toBeVisible();
  await expect(visitor.getByPlaceholder("4 位提取码")).toBeHidden();
  expect(new URL(visitor.url()).hash).toBe("");
  await visitorContext.close();
});

test("窄屏导航与文档不横滚，复制反馈不改变布局", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          if (document.body.dataset.copyTest === "failure") throw new Error("Clipboard blocked");
          const data = document.body.dataset;
          data.copyCount = String(Number(data.copyCount ?? 0) + 1);
          if (data.copyTest === "pending") {
            await new Promise<void>((resolve) =>
              document.addEventListener("clipboard-ready", () => resolve(), { once: true }),
            );
          }
          data.copied = value;
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.getByTestId("auth-form")).toHaveAttribute("data-hydrated", "true");
  await page.getByLabel("邮箱").fill(fixture.email);
  await page.getByLabel("密码", { exact: true }).fill(fixture.password);
  await page.locator("form").getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);

  for (const route of ["/home", "/guide", "/account/api-usage"]) {
    await page.goto(route);
    await page.locator("h1").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (route === "/home") {
        const tops = await page.locator(".page-header-actions .btn-light").evaluateAll(
          nodes => nodes.map(node => node.getBoundingClientRect().top),
        );
        expect(tops).toHaveLength(3);
        expect(new Set(tops).size).toBe(1);
      }
    }
    if (route === "/home") continue;
    const button = page.locator('[data-copy-variant="pill"]').first();
    await button.scrollIntoViewIfNeeded();
    const bounds = await button.boundingBox();
    expect(bounds).toMatchObject({ width: 48, height: 28 });
    await page.evaluate(() => { document.body.dataset.copyTest = "pending"; });
    await button.click();
    await button.press("Enter");
    await expect(page.locator("body")).toHaveAttribute("data-copy-count", "1");
    await page.evaluate(() => document.dispatchEvent(new Event("clipboard-ready")));
    await expect(button).toHaveAccessibleName("已复制");
    expect(await page.locator("body").getAttribute("data-copied")).toEqual(
      await page.locator("pre").first().textContent(),
    );
    expect(await button.boundingBox()).toEqual(bounds);
    await page.evaluate(() => { document.body.dataset.copyTest = "failure"; });
    // 键盘触发有明确的焦点归属，鼠标点击在不同浏览器中不一定聚焦按钮。
    await button.press("Enter");
    await expect(button).toHaveAccessibleName("复制失败，请重试");
    await expect(page.locator("textarea")).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(await button.boundingBox()).toEqual(bounds);
  }
});

test("极长汇报名和矮屏下的分享与账号弹窗可操作", async ({ page }) => {
  const original = fixture.dragReports[0];
  const title = "Alpha".repeat(18);
  await db.query("UPDATE reports SET title = $1 WHERE id = $2", [title, original.id]);
  try {
    await page.goto("/");
    await page.getByLabel("邮箱", { exact: true }).fill(fixture.email);
    await page.getByLabel("密码", { exact: true }).fill(fixture.password);
    await page.getByTestId("auth-form").getByRole("button", { name: "登录", exact: true }).click();
    await expect(page).toHaveURL(/\/home$/);
    await page.setViewportSize({ width: 320, height: 270 });
    await page.getByRole("button", { name: "分享 " + title }).click();
    const dialog = page.getByRole("dialog");
    const close = dialog.getByRole("button", { name: "关闭", exact: true });
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect(dialog.locator(".security-modal-body")).toBeInViewport({ ratio: 1 });
    await close.click();
    await page.goto("/account");
    const edit = page.locator(".settings-row").filter({ has: page.getByRole("heading", { name: "昵称" }) }).getByRole("button", { name: "修改" });
    await edit.press("Enter");
    const name = dialog.getByLabel("昵称", { exact: true });
    await name.fill("重开验证");
    await name.press("Escape");
    await expect(dialog.getByRole("button", { name: "继续修改" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("重开验证");
    await name.press("Escape");
    await dialog.getByRole("button", { name: "放弃", exact: true }).click();
    await expect(edit).toBeFocused();
  } finally {
    await db.query("UPDATE reports SET title = $1 WHERE id = $2", [original.title, original.id]);
  }
});

test("密码恢复聚焦错误字段，等待期间锁定，失败后允许重试", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 260 });
  await page.goto("/reset");
  await page.getByRole("link", { name: "重新申请重置密码" }).click();
  const email = page.getByLabel("邮箱", { exact: true });
  const send = page.getByRole("button", { name: "发送重置链接" });
  await send.click();
  await expect(email).toBeFocused();

  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/auth/request-password-reset", async (route) => {
    await pending;
    await route.fulfill({ status: 400, json: { code: "INVALID_EMAIL", message: "Invalid email" } });
  });
  await email.fill("reset@example.test");
  try {
    await send.click();
    await expect(email).toHaveJSProperty("readOnly", true);
    await expect(page.getByRole("button", { name: "发送中…" })).toBeDisabled();
  } finally {
    release();
  }
  await expect(email).toBeEditable();
  await expect(email).toBeFocused();
  await expect(email).toHaveValue("reset@example.test");

  await page.goto("/reset?token=e2e-invalid-token");
  const password = page.getByLabel("新密码", { exact: true });
  const confirm = page.getByLabel("确认新密码");
  await password.fill("Test-password-2026");
  await confirm.fill("Test-password-2025");
  await page.getByRole("button", { name: "重置密码" }).click();
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-invalid", "false");
});

test("窄屏修改昵称与裁剪、移除头像，刷新后与账号保持一致", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("auth-form")).toHaveAttribute("data-hydrated", "true");
  await page.getByLabel("邮箱").fill(fixture.email);
  await page.getByLabel("密码", { exact: true }).fill(fixture.password);
  await page.locator("form").getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  const row = page.locator(".settings-row").filter({ has: page.getByRole("heading", { name: "昵称" }) });
  const edit = row.getByRole("button", { name: "修改" });
  await edit.hover();
  await edit.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("昵称", { exact: true }).fill("审阅人 👩‍💻");
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(row).toContainText("审阅人 👩‍💻");
  const avatar = page.locator(".settings-avatar-editable");
  const png = await avatar.screenshot();
  await avatar.click();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "avatar.png", mimeType: "image/png", buffer: png,
  });
  const zoom = dialog.getByRole("slider", { name: "缩放头像" });
  await zoom.press("ArrowRight");
  const currentZoom = await zoom.inputValue();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "broken.png", mimeType: "image/png", buffer: Buffer.from("invalid"),
  });
  await expect(dialog.getByRole("alert")).toHaveText("图片无法读取，请重新选择");
  await expect(zoom).toHaveValue(currentZoom);
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(avatar.locator("img")).toHaveAttribute("src", /\/api\/account\/avatar\//);
  await page.reload();
  await expect(row).toContainText("审阅人 👩‍💻");
  await expect.poll(() => avatar.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(256);
  await avatar.click();
  await dialog.getByRole("button", { name: "移除头像" }).click();
  await expect(avatar.locator("img")).toHaveCount(0);
  await page.reload();
  await expect(avatar).toContainText("审");
});

test("认证与找回页首屏在脚本接管前后保持原位", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await checkFirstLayout(page, "/", ".auth-submit");
  await checkFirstLayout(page, "/forgot", ".status-card");
  await checkFirstLayout(page, "/reset?token=example", ".status-card");
});

test("邀请入口首帧直接显示注册，接管后仅填入邀请码", async ({ page }) => {
  let check: () => Promise<void>;
  const input = page.locator("#auth-invite-code");
  await beforeHydration(page, "/?mode=signup#invite=A1B2C3", async () => {
    await expect(page.locator(".auth-tabs")).toBeVisible();
    expect(await input.count()).toBe(1);
    await expect(input).not.toBeEditable();
    check = await trackBounds(input);
  });
  await expect(input).toHaveValue("A1B2C3");
  await check!();
});
