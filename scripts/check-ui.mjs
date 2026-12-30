// 静态检查覆盖角色引用与跨端取值。渲染尺寸、命中范围和滚动由浏览器验收。
import { existsSync, globSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const platform = "src/shared/ui/design-system.css";
const report = "workshop/design-system/report-spacing.css";
const read = (file) => readFileSync(file, "utf8");
const errors = [];
const roles = new Set();
const used = new Set();
const files = globSync("src/**/*.{css,tsx}");
for (const file of files) {
  const source = read(file);
  if (file === platform) {
    for (const [, name] of source.matchAll(/\.(btn-[\w-]+)/g)) roles.add(name);
    continue;
  }
  function reject(pattern, reason) {
    for (const match of source.matchAll(pattern)) {
      const line = source.slice(0, match.index).split("\n").length;
      errors.push(`${file}:${line} ${reason} (${match[0].trim()})`);
    }
  }
  reject(/var\(--radius-(?:xs|sm|md|lg|xl|2xl)\)/g, "Use a semantic radius");
  if (file.endsWith(".css")) {
    reject(/\b(?:border-radius|font-size)\s*:\s*[\d.]+(?:px|%)/g, "Use a design role");
    reject(/(?:^|[;{])\s*(?:background|[\w-]*color)\s*:\s*#[a-f\d]+/gim, "Use a palette role");
    reject(/^\s*\.btn-[\w-]+\s*\{/gm, "Define button variants in the shared system");
  } else {
    reject(/\b(?:rounded|text|bg|border)-\[(?:#[a-f\d]+|[\d.]+px)\]/gi, "Use a design role");
    reject(/\bh-\[(?:36|40|44)px\](?=[^"]*--radius-control)/g, "Use field heights");
    reject(/<button\b[^>]*\bhover:underline\b/g, "Use a button hover surface");
    reject(/<textarea\b(?![^>]*\bNO_AUTOFILL_INPUT_PROPS\b)/g, "Apply field defaults");
    for (const [name] of source.matchAll(/\bbtn-[\w-]+/g)) used.add(name);
  }
}
for (const role of roles.difference(used)) errors.push("Unused button role: " + role);
for (const role of used.difference(roles)) errors.push("Unknown button role: " + role);

// 只比较基础角色。科学色板、主卡圆角和正文排版保留各自的阅读密度。
function tokens(path) {
  const root = read(path).match(/:root\s*\{([^}]+)\}/)?.[1] ?? "";
  const map = new Map([...root.matchAll(/--([\w-]+):\s*([^;]+);/g)]
    .map(([, name, value]) => [name, value.trim()]));
  return (name) => {
    const visited = new Set();
    while (!visited.has(name)) {
      visited.add(name);
      const value = map.get(name);
      const ref = value?.match(/^var\(--([\w-]+)\)$/);
      if (!ref) return value;
      name = ref[1];
    }
    throw new Error("Circular UI token: " + name);
  };
}
const web = tokens(platform);
const sizes = {
  "control-height": "36px", "control-height-row": "32px", "control-height-compact": "28px",
  "option-height": "32px", "option-height-compact": "28px", "option-gap": "2px",
  "field-height-row": "40px", "close-size": "34px",
};
for (const [key, expected] of Object.entries({ ...sizes, "field-height": "44px", "control-width-short": "48px" })) {
  if (web(key) !== expected) errors.push(`Expected --${key} to be ${expected}`);
}

// 代码检出环境可以没有本机工作区。存在汇报时同时检查实际分发副本。
if (existsSync(report)) {
  const html = tokens(report);
  const pairs = {
    "text-primary": "ink", "text-body": "body", "text-secondary": "muted",
    "page-bg": "bg", surface: "card", "field-height-row": "field-height",
    "surface-sunken": "th", "control-hover": "hover",
    "success-soft": "success-bg", "danger-soft": "danger-bg", "warning-soft": "warning-bg",
  };
  const shared = [
    ...Object.keys(sizes), "radius-mark", "radius-inline", "radius-control", "radius-panel",
    "radius-dialog", "radius-pill", "radius-circle", "icon-muted", "control-bg", "text-disabled",
    "success-text", "warning-text", "danger-text",
  ];
  for (const key of new Set([...shared, ...Object.keys(pairs)])) {
    const other = pairs[key] ?? key;
    if (!web(key) || web(key) !== html(other)) errors.push(`UI mismatch: --${key} / --${other}`);
  }
  // 共享块以外的宽泛选择器也能命中运行时插入的排序和大图按钮。
  const pages = globSync("workshop/20*/report-*/{*.html,assets/*.css}");
  for (const file of pages) {
    const source = read(file);
    const css = file.endsWith(".html")
      ? [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match => match[1]).join("\n")
      : source;
    if (/(?:^|[},])\s*button\[data-ui-kind\]/m.test(css.replace(/\/\*[\s\S]*?\*\//g, ""))) {
      errors.push(file + ": Scope generic button rules to their control role");
    }
  }
  const changes = execFileSync("python3", ["workshop/design-system/apply-spacing.py", "--dry-run", "--all"], { encoding: "utf8" });
  if (changes.trim()) errors.push("Unsynced report assets:\n" + changes);
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`UI checks passed: ${files.length} platform files, ${roles.size} button roles. ` +
    (existsSync(report) ? "Report roles and assets aligned." : "Local workshop unavailable."));
}
