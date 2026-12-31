import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseEnv } from "node:util";
import { documentedEnvKeys, environmentSchema } from "./schema";
import { parseEnvValue } from "./server";

/* 环境契约校验：
 *   schema ←→ .env.example（开发者文档不漂移）
 *   schema ←→ 本地 .env.local（存在时校验始终必需项）
 * 新增必需密钥时，未注册 schema 或未写进 .env.example 都会在本地检查中失败。
 */

const ROOT = process.cwd();

function parseEnvFile(file: string) {
  return parseEnv(readFileSync(file, "utf8"));
}

describe("环境契约", () => {
  it(".env.example 与 schema 完全同步（双向无缺漏）", () => {
    const example = parseEnvFile(path.join(ROOT, ".env.example"));
    const documented = new Set<string>(documentedEnvKeys);
    const exampleKeys = new Set(Object.keys(example));

    const missingInExample = [...documented].filter((k) => !exampleKeys.has(k));
    const extraInExample = [...exampleKeys].filter((k) => !documented.has(k));
    expect(
      missingInExample,
      "schema 已注册但 .env.example 缺失（开发者文档漂移）",
    ).toEqual([]);
    expect(
      extraInExample,
      ".env.example 存在未注册 schema 的变量（先在 schema.ts 注册）",
    ).toEqual([]);

    // 文档值本身也要通过格式校验（如 SMTP_PORT=465）
    for (const key of documentedEnvKeys) {
      if (example[key]?.trim()) parseEnvValue(key, example[key], false);
    }
  });

  it(
    "本地 .env.local 满足始终必需项（存在时才校验）",
    { skip: !existsSync(path.join(ROOT, ".env.local")) },
    () => {
      const local = parseEnvFile(path.join(ROOT, ".env.local"));
      for (const key of documentedEnvKeys) {
        if (environmentSchema[key].required === "always") {
          parseEnvValue(key, local[key], false);
        }
      }
    },
  );

});
