import { beforeEach, describe, expect, it, vi } from "vitest";
import { Rollback, withTransaction } from "./transaction";
import { withSessionLocks, withStorageLocks } from "./client";

const client = vi.hoisted(() => ({
  query: vi.fn(),
  release: vi.fn(),
  getTransactionStatus: () => "I",
}));
vi.mock("pg", () => ({
  Pool: class {
    on() {}
    async connect() { return client; }
  },
}));
vi.mock("@/infrastructure/logging/logger", () => ({ logger: { error: vi.fn() } }));

describe("会话锁归还连接", () => {
  beforeEach(() => {
    client.query.mockReset().mockResolvedValue({ rows: [{ released: true }] });
    client.release.mockReset();
  });

  it("先全局后用户加锁，业务抛错时逆序释放", async () => {
    const cause = new Error("write failed");
    await expect(withStorageLocks("test", async () => { throw cause; })).rejects.toBe(cause);
    expect(client.query.mock.calls.map(([sql, [key]]) => [
      sql.includes("pg_advisory_unlock") ? "unlock" : "lock", key,
    ])).toEqual([
      ["lock", "storage-quota:global"],
      ["lock", "storage-quota:test"],
      ["unlock", "storage-quota:test"],
      ["unlock", "storage-quota:global"],
    ]);
    expect(client.release).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("第二把锁获取失败时销毁会话，业务不执行", async () => {
    const cause = new Error("lock timed out");
    client.query.mockResolvedValueOnce({}).mockRejectedValueOnce(cause);
    const run = vi.fn();
    await expect(withSessionLocks(["one", "two"], run)).rejects.toBe(cause);
    expect(run).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("解锁未得到确认时销毁会话，保留已提交的结果", async () => {
    client.query.mockResolvedValueOnce({}).mockResolvedValueOnce({ rows: [{ released: false }] });
    await expect(withSessionLocks(["one"], async () => "committed")).resolves.toBe("committed");
    expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("清理时断连不能掩盖原始业务错误", async () => {
    const failure = new Error("operation failed");
    client.query.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("connection lost"));
    await expect(withSessionLocks(["one"], async () => { throw failure; })).rejects.toBe(failure);
    expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
  });
});

describe("事务完成与连接生命周期", () => {
  beforeEach(() => {
    client.query.mockReset().mockImplementation(async (command: string) => ({ command, rows: [{ released: true }] }));
    client.release.mockReset();
  });

  it("业务主动回滚时返回领域结果，并且只由外层释放会话", async () => {
    const result = await withSessionLocks(["one"], (session) =>
      withTransaction(async (connection) => {
        expect(connection).toBe(session);
        return new Rollback("rejected");
      }, session),
    );
    expect(result).toBe("rejected");
    expect(client.query.mock.calls.slice(1, 3)).toEqual([["BEGIN"], ["ROLLBACK"]]);
    expect(client.release).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("提交已中止的事务不能返回业务成功", async () => {
    client.query.mockResolvedValueOnce({}).mockResolvedValueOnce({ command: "ROLLBACK" });
    await expect(withTransaction(async () => true)).rejects.toThrow("unexpected transaction completion command");
    expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("提交应答丢失时不重放业务，也不再发送回滚", async () => {
    const lost = new Error("connection lost");
    client.query.mockResolvedValueOnce({}).mockRejectedValueOnce(lost);
    const write = vi.fn(async () => true);
    await expect(withTransaction(write)).rejects.toBe(lost);
    expect(write).toHaveBeenCalledOnce();
    expect(client.query.mock.calls).toEqual([["BEGIN"], ["COMMIT"]]);
    expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("回滚失败时保留原始异常并销毁连接", async () => {
    const failure = new Error("write failed");
    client.query.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("rollback failed"));
    await expect(withTransaction(async () => { throw failure; })).rejects.toBe(failure);
    expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
  });
});
