import { expect, it } from "vitest";
import { withTaskLock } from "./task-lock";

it("维护锁跨连接互斥，异常退出后可重新获取", async () => {
  const name = crypto.randomUUID();
  await expect(
    withTaskLock(name, async (signal) => {
      expect(signal.aborted).toBe(false);
      expect(await withTaskLock(name, async () => "unexpected")).toBe("busy");
      throw new Error("interrupted");
    }),
  ).rejects.toThrow("interrupted");
  expect(await withTaskLock(name, async () => "done")).toBe("done");
});
