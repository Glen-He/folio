import type { PoolClient } from "pg";
import { logger } from "@/infrastructure/logging/logger";
import { db } from "./client";

/** 业务拒绝时回滚已经执行的写入，仍向调用方返回领域结果。 */
export class Rollback<T> {
  constructor(readonly value: T) {}
}

/**
 * 同一事务只使用一个连接。持有会话锁时传入原连接，禁止嵌套开启事务。
 * 仅在确认提交或回滚后归还连接，提交应答丢失时不重放业务。
 */
export async function withTransaction<T>(
  run: (client: PoolClient) => Promise<T | Rollback<T>>,
  session?: PoolClient,
): Promise<T> {
  const client = session ?? await db.connect();
  let reusable = false;
  try {
    if (client.getTransactionStatus() !== "I") {
      throw new Error("transaction requires an idle connection");
    }
    await client.query("BEGIN");
    let result: T | Rollback<T>;
    try {
      result = await run(client);
    } catch (error) {
      try {
        await client.query("ROLLBACK");
        reusable = true;
      } catch {
        logger.error("database", "transaction rollback failed");
      }
      throw error;
    }
    const command = result instanceof Rollback ? "ROLLBACK" : "COMMIT";
    const response = await client.query(command);
    // PostgreSQL 对已中止事务的 COMMIT 会返回 ROLLBACK。
    if (response.command !== command) {
      throw new Error("unexpected transaction completion command");
    }
    reusable = true;
    return result instanceof Rollback ? result.value : result;
  } finally {
    // 外层会话锁负责验证并释放自己持有的连接。
    if (!session) client.release(!reusable || client.getTransactionStatus() !== "I");
  }
}
