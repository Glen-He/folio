// 用独立源码夹具验证检查器本身，避免白名单和外部模块检查静默失效。
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
const checker = fileURLToPath(new URL("./check-architecture.mjs", import.meta.url));
function check(files, config) {
  const root = mkdtempSync(path.join(tmpdir(), "architecture-"));
  try {
    if (config) writeFileSync(path.join(root, "tsconfig.json"), JSON.stringify(config));
    for (const [file, content] of Object.entries(files)) {
      const target = path.join(root, "src", file);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    return spawnSync(process.execPath, [checker], { cwd: root, encoding: "utf8" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
for (const specifier of [
  "fs",
  "node:fs/promises",
  "child_process",
  "pg",
  "nodemailer",
  "@/infrastructure/database/transaction",
  "@/infrastructure/database/migrations",
  "@/infrastructure/database/client",
  "../../../infrastructure/database/client.ts",
]) {
  test(`普通路由拒绝底层访问：${specifier}`, () => {
    const result = check({
      "app/api/example/route.ts": `import source from ${JSON.stringify(specifier)};`,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Route Handler must call a feature use case/);
  });
}
test("仅登记的报告文件流端点可直接读取文件", () => {
  assert.equal(check({ "app/report/[cap]/[...path]/route.ts": 'import fs from "node:fs";' }).status, 0);
});
test("生产 Feature 环必须失败，测试可以跨层验证组合行为", () => {
  const cycle = check({
    "features/reports/a.ts": 'export * from "@/features/sharing/b";',
    "features/sharing/b.ts": 'import type { A } from "@/features/reports/a";',
  });
  assert.match(cycle.stderr, /feature dependency cycle/);
  assert.equal(
    check({
      "infrastructure/db.test.ts": 'import { x } from "@/features/reports/a";',
      "features/reports/a.ts": "export const x = 1;",
    }).status,
    0,
  );
});
test("拒绝未登记的跨域依赖，文件流端点不能借例外执行事务", () => {
  assert.equal(
    check({ "features/sharing/a.ts": 'import "@/features/reports/display-mode";' }).status,
    0,
  );
  assert.match(
    check({ "features/reports/a.ts": 'import "../sharing/b";' }).stderr,
    /forbidden feature dependency/,
  );
  assert.match(check({ "features/unknown/a.ts": "" }).stderr, /unregistered feature/);
  assert.match(
    check({ "app/report/[cap]/[...path]/route.ts": 'import "@/infrastructure/database/transaction";' })
      .stderr,
    /Route Handler/,
  );
});

test("动态 import、require、import = require、模板字面量与类型级 import 均受架构边界约束", () => {
  assert.equal(
    check({ "app/api/example/route.ts": 'export const load = () => import("pg");' }).status,
    1,
  );
  assert.equal(
    check({ "app/api/example/route.ts": "export const load = () => require(`node:fs`);" }).status,
    1,
  );
  assert.equal(
    check({ "app/api/example/route.ts": 'import fs = require("node:fs"); export { fs };' }).status,
    1,
  );
  assert.equal(
    check({
      "infrastructure/leak.ts": 'export type Leak = typeof import("@/features/reports/a");',
      "features/reports/a.ts": "export const x = 1;",
    }).status,
    1,
  );
});
test("源码存在语法错误时检查器必须报错而非静默放行", () => {
  const result = check({ "features/a/broken.ts": "import { from 'broken';" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /failed to parse/);
});

test("通用交互依赖只在共享界面层接入，覆盖根包与子路径", () => {
  for (const specifier of [
    "@base-ui/react",
    "@base-ui/react/menu",
    "@daypicker/react",
    "@daypicker/react/locale/zh-CN",
  ]) {
    const source = `import "${specifier}";`;
    assert.equal(check({ "shared/ui/example.tsx": source }).status, 0);
    assert.match(check({ "features/auth/example.tsx": source }).stderr, /UI primitives/);
  }
});

test("私有 API、越权写入和未登记的跨域联查均失败", () => {
  for (const sql of [
    "SELECT id FROM reports",
    'DELETE FROM "report_shares"',
    "UPDATE public.reports SET title=$1",
  ]) {
    assert.match(
      check({ "features/reviews/oops.ts": `const sql = ${JSON.stringify(sql)};` }).stderr,
      /SQL ownership/,
    );
  }
  assert.match(
    check({ "features/reviews/review-store.ts": "const q = `DELETE FROM reports`;" }).stderr,
    /SQL ownership/,
  );
  assert.match(
    check({ "features/sharing/a.ts": 'import "@/features/reports/upload/zip";' }).stderr,
    /private report module/,
  );
});

test("只有迁移目录允许基础设施直接维护领域表", () => {
  for (const layer of ["shared", "infrastructure"]) {
    assert.match(
      check({ [`${layer}/example.ts`]: 'const sql="DELETE FROM reports";' }).stderr,
      /SQL ownership/,
    );
  }
  assert.equal(
    check({ "infrastructure/database/migrations/001.ts": 'const sql="UPDATE reports SET title=$1";' })
      .status,
    0,
  );
});

test("沙箱入口不得绕过主项目严格类型检查", () => {
  for (const extension of ["js", "jsx", "mjs", "cjs"]) {
    assert.match(
      check({ [`features/report-runtime/entry.${extension}`]: "const value=1;" }).stderr,
      /strict TypeScript/,
    );
  }
  const files = {
    "features/report-runtime/entry.ts": "export const value=1;",
    "app/page.ts": "export const title=1;",
  };
  const compilerOptions = { strict: true, noUnusedLocals: true, noUnusedParameters: true };
  assert.equal(check(files, { compilerOptions }).status, 0);
  for (const flag of [
    "strictNullChecks",
    "noImplicitAny",
    "strict",
    "noUnusedLocals",
    "noUnusedParameters",
  ]) {
    assert.match(
      check(files, { compilerOptions: { ...compilerOptions, [flag]: false } }).stderr,
      /strict TypeScript/,
    );
  }
  assert.match(
    check(files, { compilerOptions, include: ["src/app/**/*.ts"] }).stderr,
    /missing from main TypeScript/,
  );
});
