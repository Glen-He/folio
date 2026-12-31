import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  query: vi.fn(),
  remove: vi.fn(async () => {}),
  move: vi.fn(async () => ({ trashed: "data", manifest: "manifest" })),
}));

vi.mock("@/infrastructure/database/client", () => ({
  db: { query: vi.fn(), connect: vi.fn() },
  withStorageLocks: vi.fn(
    async (_userId: string, fn: (client: { query: typeof mocked.query; getTransactionStatus: () => string }) => unknown) =>
      fn({ query: mocked.query, getTransactionStatus: () => "I" }),
  ),
}));

vi.mock("@/features/reports/storage/report-storage", () => ({
  moveUserDirToTrash: mocked.move,
  removeTrashedDir: mocked.remove,
}));

import { deleteUserPermanently } from "@/features/account/account-deletion";

describe("账号物理删除", () => {
  beforeEach(() => {
    mocked.query.mockReset();
    mocked.remove.mockClear();
    mocked.move.mockClear();
  });

  it("在删除账号的同一事务中清除按邮箱保存的个人数据", async () => {
    mocked.query.mockImplementation(async (sql: string) => {
      if (sql === "COMMIT" || sql === "ROLLBACK") return { command: sql };
      if (sql.includes("SELECT email FROM")) {
        return { rows: [{ email: "person@example.test" }], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM "user"')) return { rows: [], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });

    await expect(deleteUserPermanently("user-1", "guest")).resolves.toBe(true);
    const sql = mocked.query.mock.calls.map((call) => String(call[0])).join("\n");
    expect(sql).toContain("DELETE FROM security_logs");
    expect(sql).toContain("DELETE FROM otp_codes");
    expect(sql).toContain("DELETE FROM verification");
    expect(sql.indexOf("DELETE FROM security_logs")).toBeLessThan(
      sql.indexOf('DELETE FROM "user"'),
    );
    expect(sql).toContain("COMMIT");
    expect(mocked.remove).toHaveBeenCalledOnce();
    expect(mocked.move).toHaveBeenCalledOnce();
  });

  it("删除资格已失效时不移动用户目录", async () => {
    mocked.query.mockImplementation(async (sql: string) => {
      if (sql === "COMMIT" || sql === "ROLLBACK") return { command: sql };
      if (sql.includes("SELECT email FROM")) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 0 };
    });

    await expect(deleteUserPermanently("user-1", "account")).resolves.toBe(false);
    expect(mocked.move).not.toHaveBeenCalled();
    expect(mocked.remove).not.toHaveBeenCalled();
  });

  it("提交应答丢失时保留清单和数据，交由后台核对", async () => {
    mocked.query.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT email FROM")) return { rows: [{ email: "guest@example.test" }] };
      if (sql === "COMMIT") throw new Error("connection lost");
      return { rowCount: 1 };
    });
    await expect(deleteUserPermanently("user-1", "guest")).rejects.toThrow("connection lost");
    expect(mocked.move).toHaveBeenCalledOnce();
    expect(mocked.remove).not.toHaveBeenCalled();
  });
});
