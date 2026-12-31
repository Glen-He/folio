// 循环依赖检查：使用 Rust oxc-parser AST 扫描 src/ 内生产模块的静态导入、
// 再导出与字面量动态 import，构建真实的仓库内依赖图并检出全部环。
import path from "node:path";
import { extractModuleSpecifiers } from "./extract-module-specifiers.mjs";
import { ROOT, SOURCE_EXTENSIONS, absoluteModule, sourceFiles } from "./source-files.mjs";

const { files } = sourceFiles();
const graph = new Map();
const modules = new Set(files);

function resolveSpecifier(specifier, fromFile) {
  const base = absoluteModule(specifier, fromFile);
  if (!base) return null;
  const candidates = [
    base,
    ...SOURCE_EXTENSIONS.map((extension) => `${base}${extension}`),
    ...SOURCE_EXTENSIONS.map((extension) => path.join(base, `index${extension}`)),
  ];
  return candidates.find((candidate) => modules.has(candidate)) ?? null;
}

let edgeCount = 0;

for (const file of files) {
  const dependencies = new Set();
  for (const specifier of extractModuleSpecifiers(file, ROOT)) {
    const resolved = resolveSpecifier(specifier, file);
    if (resolved) dependencies.add(resolved);
  }
  edgeCount += dependencies.size;
  graph.set(file, dependencies);
}

const WHITE = 0;
const GRAY = 1;
const BLACK = 2;
const colors = new Map(files.map((file) => [file, WHITE]));
const stack = [];
const cycleKeys = new Set();
const cycles = [];

function canonicalCycle(cycle) {
  const body = cycle.slice(0, -1);
  const rotations = body.map((_, index) => [
    ...body.slice(index),
    ...body.slice(0, index),
  ]);
  rotations.sort((a, b) => a.join("\0").localeCompare(b.join("\0")));
  const canonical = rotations[0];
  return [...canonical, canonical[0]];
}

function visit(file) {
  colors.set(file, GRAY);
  stack.push(file);
  for (const dependency of graph.get(file) ?? []) {
    if (!graph.has(dependency)) continue;
    if (colors.get(dependency) === GRAY) {
      const start = stack.lastIndexOf(dependency);
      const cycle = canonicalCycle([...stack.slice(start), dependency]);
      const key = cycle.join("\0");
      if (!cycleKeys.has(key)) {
        cycleKeys.add(key);
        cycles.push(cycle);
      }
    } else if (colors.get(dependency) === WHITE) {
      visit(dependency);
    }
  }
  stack.pop();
  colors.set(file, BLACK);
}

for (const file of files) {
  if (colors.get(file) === WHITE) visit(file);
}

const relative = (file) => path.relative(ROOT, file);
if (cycles.length > 0) {
  console.error("import cycles detected:");
  for (const cycle of cycles) {
    console.error(`  ${cycle.map(relative).join(" -> ")}`);
  }
  process.exit(1);
}

console.log(
  `no import cycles across ${files.length} modules and ${edgeCount} internal edges`,
);
