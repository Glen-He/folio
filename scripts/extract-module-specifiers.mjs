// 模块说明符提取器：使用 Rust oxc-parser 解析 TypeScript/TSX AST，
// 统一提取静态导入、再导出、字面量动态 import、require、import = require
// 以及类型级 import("...")，供架构检查与循环依赖检查共用。
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";

function staticStringValue(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (
    node.type === "TemplateLiteral" &&
    node.expressions?.length === 0 &&
    node.quasis?.length === 1 &&
    typeof node.quasis[0]?.value?.cooked === "string"
  ) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

export function extractModuleSpecifiers(file, rootDir, sourceText, onString) {
  const content = sourceText ?? readFileSync(file, "utf8");
  const { program, errors } = parseSync(file, content);
  if (errors.length > 0) {
    const label = rootDir ? path.relative(rootDir, file) : file;
    throw new Error(`failed to parse ${label}: ${errors[0].message}`);
  }
  const result = new Set();

  function record(node) {
    const value = staticStringValue(node);
    if (value !== null) result.add(value);
  }

  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (onString && node.type === "Literal" && typeof node.value === "string") onString(node.value);
    if (onString && node.type === "TemplateElement") onString(node.value.cooked ?? node.value.raw);
    switch (node.type) {
      case "ImportDeclaration":
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration":
      case "ImportExpression":
      case "TSImportType":
        record(node.source);
        break;
      case "CallExpression":
        if (
          node.callee?.type === "Identifier" &&
          node.callee.name === "require" &&
          node.arguments?.length === 1
        ) {
          record(node.arguments[0]);
        }
        break;
      case "TSImportEqualsDeclaration":
        if (node.moduleReference?.type === "TSExternalModuleReference") {
          record(node.moduleReference.expression);
        }
        break;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "type" || key === "start" || key === "end") continue;
      if (value && typeof value === "object") visit(value);
    }
  }

  visit(program);
  return result;
}
