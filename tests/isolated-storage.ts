import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

// 每个测试文件独占目录。清理只使用创建时保存的路径，避免测试修改环境变量后误删。
const root = mkdtempSync(join(tmpdir(), "report-test-"));
process.env.REPORTS_DATA_DIR = root;
afterAll(() => rmSync(root, { recursive: true, force: true }));
