// 架构边界检查：使用 Rust oxc-parser 解析 AST，补足 Linter 无法覆盖的相对导入、
// Feature 级依赖环与 Route Handler 直接访问底层数据库等问题。违反规则时检查直接失败。
import { existsSync } from "node:fs";
import path from "node:path";
import { extractModuleSpecifiers } from "./extract-module-specifiers.mjs";
import { ROOT, SRC, absoluteModule, sourceFiles } from "./source-files.mjs";

// 只登记直接跨域调用。新增依赖必须同时审查职责归属和依赖方向。
const FEATURE_DEPENDENCIES = new Map([
  ["identity", []],
  ["reports", []],
  ["security-audit", []],
  ["auth", ["security-audit"]],
  ["account", ["auth", "identity", "reports", "security-audit"]],
  ["guest", ["account", "auth", "reports"]],
  ["session", ["auth", "guest"]],
  ["administration", ["auth", "session"]],
  ["sharing", ["auth", "reports", "session"]],
  ["report-management", ["reports", "sharing"]],
  ["reviews", ["identity", "reports", "session", "sharing"]],
  ["maintenance", ["account", "guest", "reports"]],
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
    if (!FEATURE_DEPENDENCIES.has(sourceFeature)) violations.push(`unregistered feature: ${sourceFeature}`);
  }
  for (const specifier of extractModuleSpecifiers(file, ROOT)) {
    if (/^@(?:base-ui|daypicker)\/react(?:\/|$)/.test(specifier) && !relativeFile.startsWith("src/shared/ui/")) {
      violations.push(`${relativeFile}: UI primitives must be composed in shared/ui (${specifier})`);
    }
    const moduleName = specifier.replace(/^node:/, "");
    if (route && (
      /^(?:child_process|sqlite|pg|nodemailer)(?:\/|$)/.test(moduleName) ||
      (/^fs(?:\/|$)/.test(moduleName) && relativeFile !== HEALTH_ROUTE && relativeFile !== FILE_ROUTE)
    )) {
      violations.push(`${relativeFile}: Route Handler must call a feature use case instead of ${specifier}`);
    }
    const target = absoluteModule(specifier, file);
    if (!target) continue;
    const targetLayer = layer(target);
    const targetFeature = feature(target);
    const relativeTarget = path.relative(SRC, target).replaceAll(path.sep, "/");

    if (
      (sourceLayer === "infrastructure" &&
        ["app", "features", "shared"].includes(targetLayer)) ||
      (sourceLayer === "shared" &&
        ["app", "features", "infrastructure"].includes(targetLayer)) ||
      (sourceLayer === "features" && targetLayer === "app") ||
      (sourceFeature === "identity" && targetLayer === "infrastructure")
    ) {
      violations.push(`${relativeFile}: forbidden ${sourceLayer} -> ${targetLayer} import (${specifier})`);
    }

    if (
      route &&
      ((relativeTarget.startsWith("infrastructure/database/") &&
        !/^infrastructure\/database\/rate-limit(?:\.[cm]?tsx?)?$/.test(relativeTarget) &&
        !(relativeFile === HEALTH_ROUTE && /^infrastructure\/database\/client(?:\.[cm]?tsx?)?$/.test(relativeTarget))) ||
        relativeTarget.startsWith("infrastructure/email/"))
    ) {
      violations.push(
        `${relativeFile}: Route Handler must call a feature use case instead of ${specifier}`,
      );
    }

    if (sourceFeature && targetFeature && sourceFeature !== targetFeature) {
      if (!FEATURE_DEPENDENCIES.get(sourceFeature)?.includes(targetFeature)) {
        violations.push(`${relativeFile}: forbidden feature dependency ${sourceFeature} -> ${targetFeature}`);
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

const edgeCount = [...featureGraph.values()].reduce(
  (sum, dependencies) => sum + dependencies.size,
  0,
);
console.log(
  `architecture boundaries valid across ${featureGraph.size} features and ${edgeCount} feature edges`,
);
