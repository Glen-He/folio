// 架构边界检查：使用 Rust oxc-parser 解析 AST，补足 Linter 无法覆盖的相对导入、
// Feature 级依赖环与 Route Handler 直接访问底层数据库等问题。违反规则时检查直接失败。
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { extractModuleSpecifiers } from "./extract-module-specifiers.mjs";
import { ROOT, SRC, absoluteModule, sourceFiles } from "./source-files.mjs";

// 只登记直接跨域调用。新增依赖必须同时审查职责归属和依赖方向。
const FEATURE_DEPENDENCIES = new Map([
  ["identity", []],
  ["report-protocol", []],
  ["report-runtime", ["report-protocol"]],
  ["report-access", []],
  ["reports", ["report-protocol", "report-access"]],
  ["security-audit", []],
  ["auth", ["security-audit"]],
  ["account", ["auth", "identity", "reports", "security-audit"]],
  ["guest", ["account", "auth", "reports"]],
  ["session", ["auth", "guest"]],
  ["administration", ["auth", "session"]],
  ["sharing", ["report-protocol", "auth", "reports", "session"]],
  ["report-management", ["reports", "sharing"]],
  ["reviews", ["report-access", "report-protocol", "identity", "reports", "session", "sharing"]],
  ["maintenance", ["reviews", "account", "guest", "reports"]],
]);

// 仅登记按业务需要的只读联查，写入必须在所属域完成。
const TABLES = {
  reports: "reports",
  report_operations: "reports",
  report_search_index: "reports",
  report_shares: "sharing",
  share_boards: "sharing",
  share_board_items: "sharing",
  report_reviews: "reviews",
  report_review_items: "reviews",
  report_review_replies: "reviews",
  review_operations: "reviews",
  maintenance_state: "maintenance",
};
const READERS = {
  reports: [
    "sharing/public-share-board",
    "sharing/report-share",
    "sharing/rotate-report-share",
    "sharing/share-board",
    "reviews/review-access",
    "reviews/review-store",
  ],
  report_shares: ["report-access/active-source"],
  share_boards: ["report-access/active-source"],
  share_board_items: ["report-access/active-source"],
};
const REPORT_API = new Set([
  "data/report-cards",
  "data/report-order",
  "data/report-query",
  "data/demo-reports",
  "display-mode",
  "report-capability",
  "report-card-link",
  "serving/report-origin",
  "storage/report-storage",
  "tag-colors",
  "upload/delete-report-dialog",
  "viewer/report-frame",
  "viewer/report-header",
  "upload/report-operation",
]);

const HEALTH_ROUTE = "src/app/api/health/route.ts";
const FILE_ROUTE = "src/app/report/[cap]/[...path]/route.ts";
const FORBIDDEN_SOURCE_DIRECTORIES = ["lib", "components", "actions"];

function layer(file) {
  const relative = path.relative(SRC, file).replaceAll(path.sep, "/");
  return relative.split("/")[0];
}

function feature(file) {
  const relative = path.relative(path.join(SRC, "features"), file);
  if (relative.startsWith("..")) return null;
  return relative.split(path.sep)[0];
}

const { files, artifacts } = sourceFiles();
const violations = [];
const featureGraph = new Map();

// 沙箱入口由打包器加载，主程序没有静态导入。用编译器解析后的根文件清单检查覆盖范围。
function checkRuntimeProject(runtimeFiles) {
  const manifest = import.meta.resolve("typescript/package.json");
  const { bin } = JSON.parse(readFileSync(new URL(manifest), "utf8"));
  const tsc = fileURLToPath(new URL(bin.tsc, manifest));
  const config = JSON.parse(
    execFileSync(process.execPath, [tsc, "--showConfig", "-p", "tsconfig.json"], { encoding: "utf8" }),
  );
  const opts = config.compilerOptions;
  if (
    !opts.strict ||
    !opts.noUnusedLocals ||
    !opts.noUnusedParameters ||
    opts.noCheck ||
    Object.entries(opts).some(
      ([key, value]) =>
        value === false &&
        (/^strict[A-Z]/.test(key) ||
          ["noImplicitAny", "noImplicitThis", "alwaysStrict", "useUnknownInCatchVariables"].includes(
            key,
          )),
    )
  ) {
    violations.push("tsconfig.json: strict TypeScript and unused symbol checks are required");
  }
  const roots = new Set(config.files.map((file) => path.resolve(ROOT, file)));
  for (const file of runtimeFiles) {
    if (!roots.has(file))
      violations.push(
        `${path.relative(ROOT, file)}: sandbox source missing from main TypeScript project`,
      );
  }
}
const runtimeFiles = files.filter((file) => feature(file) === "report-runtime" && file.endsWith(".ts"));
if (runtimeFiles.length) checkRuntimeProject(runtimeFiles);

for (const directory of FORBIDDEN_SOURCE_DIRECTORIES) {
  if (existsSync(path.join(SRC, directory))) {
    violations.push(`src/${directory}: forbidden generic source directory`);
  }
}

for (const file of artifacts) {
  violations.push(`${path.relative(ROOT, file)}: forbidden generated artifact`);
}

for (const file of files) {
  const relativeFile = path.relative(ROOT, file).replaceAll(path.sep, "/");
  const route = /\/route\.[cm]?tsx?$/.test(relativeFile);
  const sourceLayer = layer(file);
  const sourceFeature = feature(file);
  if (sourceFeature && !featureGraph.has(sourceFeature)) {
    featureGraph.set(sourceFeature, new Set());
    if (!FEATURE_DEPENDENCIES.has(sourceFeature))
      violations.push(`unregistered feature: ${sourceFeature}`);
  }
  if (sourceFeature === "report-runtime" && !relativeFile.endsWith(".ts")) {
    violations.push(`${relativeFile}: sandbox runtime must be strict TypeScript`);
  }
  function checkSql(text) {
    if (relativeFile.startsWith("src/infrastructure/database/migrations/")) return;
    const sqlModule = relativeFile.replace(/^src\/features\//, "").replace(/\.[^.]+$/, "");
    for (const match of text.matchAll(
      /\b(insert\s+into|delete\s+from|update|truncate(?:\s+table)?|merge\s+into|join|from)\s+(?:only\s+)?(?:["\w]+\.)?"?(\w+)\b/gi,
    )) {
      const verb = match[1].toLowerCase(),
        table = match[2].toLowerCase();
      if (!Object.hasOwn(TABLES, table) || TABLES[table] === sourceFeature) continue;
      if (["from", "join"].includes(verb) && READERS[table]?.includes(sqlModule)) continue;
      violations.push(
        `${relativeFile}: SQL ownership violation: ${verb} ${table} belongs to ${TABLES[table]}`,
      );
    }
  }
  for (const specifier of extractModuleSpecifiers(file, ROOT, undefined, checkSql)) {
    if (
      /^@(?:base-ui|daypicker)\/react(?:\/|$)/.test(specifier) &&
      !relativeFile.startsWith("src/shared/ui/")
    ) {
      violations.push(`${relativeFile}: UI primitives must be composed in shared/ui (${specifier})`);
    }
    const moduleName = specifier.replace(/^node:/, "");
    if (
      route &&
      (/^(?:child_process|sqlite|pg|nodemailer)(?:\/|$)/.test(moduleName) ||
        (/^fs(?:\/|$)/.test(moduleName) &&
          relativeFile !== HEALTH_ROUTE &&
          relativeFile !== FILE_ROUTE))
    ) {
      violations.push(
        `${relativeFile}: Route Handler must call a feature use case instead of ${specifier}`,
      );
    }
    const target = absoluteModule(specifier, file);
    if (!target) continue;
    const targetLayer = layer(target);
    const targetFeature = feature(target);
    const relativeTarget = path.relative(SRC, target).replaceAll(path.sep, "/");

    if (
      (sourceLayer === "infrastructure" && ["app", "features", "shared"].includes(targetLayer)) ||
      (sourceLayer === "shared" && ["app", "features", "infrastructure"].includes(targetLayer)) ||
      (sourceLayer === "features" && targetLayer === "app") ||
      (sourceFeature === "identity" && targetLayer === "infrastructure")
    ) {
      violations.push(
        `${relativeFile}: forbidden ${sourceLayer} -> ${targetLayer} import (${specifier})`,
      );
    }

    if (
      route &&
      ((relativeTarget.startsWith("infrastructure/database/") &&
        !/^infrastructure\/database\/rate-limit(?:\.[cm]?tsx?)?$/.test(relativeTarget)) ||
        relativeTarget.startsWith("infrastructure/email/"))
    ) {
      violations.push(
        `${relativeFile}: Route Handler must call a feature use case instead of ${specifier}`,
      );
    }

    if (sourceFeature && targetFeature && sourceFeature !== targetFeature) {
      const subpath = relativeTarget
        .split("/")
        .slice(2)
        .join("/")
        .replace(/\.[cm]?[jt]sx?$/, "");
      if (targetFeature === "reports" && !REPORT_API.has(subpath)) {
        violations.push(`${relativeFile}: private report module ${specifier}`);
      }
      if (!FEATURE_DEPENDENCIES.get(sourceFeature)?.includes(targetFeature)) {
        violations.push(
          `${relativeFile}: forbidden feature dependency ${sourceFeature} -> ${targetFeature}`,
        );
      }
      featureGraph.get(sourceFeature).add(targetFeature);
    }
  }
}

const visiting = new Set();
const visited = new Set();
const stack = [];
const featureCycles = new Set();

function visitFeature(current) {
  visiting.add(current);
  stack.push(current);
  for (const dependency of featureGraph.get(current) ?? []) {
    if (visiting.has(dependency)) {
      const start = stack.lastIndexOf(dependency);
      featureCycles.add([...stack.slice(start), dependency].join(" -> "));
    } else if (!visited.has(dependency)) {
      visitFeature(dependency);
    }
  }
  stack.pop();
  visiting.delete(current);
  visited.add(current);
}

for (const current of featureGraph.keys()) {
  if (!visited.has(current)) visitFeature(current);
}

for (const cycle of featureCycles) {
  violations.push(`feature dependency cycle: ${cycle}`);
}

if (violations.length > 0) {
  console.error("architecture violations detected:");
  for (const violation of violations) console.error(`  ${violation}`);
  process.exit(1);
}

const edgeCount = [...featureGraph.values()].reduce((sum, dependencies) => sum + dependencies.size, 0);
console.log(
  `architecture boundaries valid across ${featureGraph.size} features and ${edgeCount} feature edges`,
);
