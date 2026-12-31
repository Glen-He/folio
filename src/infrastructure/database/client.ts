import { Pool, type PoolClient } from "pg";
import { logger } from "@/infrastructure/logging/logger";
import { serverEnv } from "@/infrastructure/environment/server";

function createPool(timeout: number): Pool {
  const pool = new Pool({
    connectionString: serverEnv.DATABASE_URL,
    max: serverEnv.DB_POOL_MAX,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    query_timeout: timeout,
    statement_timeout: timeout,
    lock_timeout: Math.min(timeout, 5_000),
  });
  pool.on("error", (error) => logger.error("database", "idle pool connection failed", error));
  return pool;
}

// 注册时业务连接持有邮箱锁，认证中间件与认证库共用独立池，避免在同一池中嵌套借用。
export const db = createPool(serverEnv.DB_QUERY_TIMEOUT_MS);
export const authDb = createPool(serverEnv.AUTH_DB_QUERY_TIMEOUT_MS);

// 清理故障不能覆盖已提交的业务结果。锁名可能含用户标识，不写入日志。
async function unlockSession(client: PoolClient, keys: readonly string[]): Promise<boolean> {
  if (client.getTransactionStatus() !== "I") return false;
  try {
    for (const key of keys.toReversed()) {
      const { rows } = await client.query<{ released: boolean }>(
        "SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS released",
        [key],
      );
      if (!rows[0]?.released) throw new Error("session lock was not held");
    }
    return true;
  } catch {
    logger.error("database", "discarding session after advisory unlock failure");
    return false;
  }
}

/** 按调用方给定的顺序持有会话锁。只把已确认解锁的空闲连接放回池中。 */
export async function withSessionLocks<T>(
  keys: readonly [string, ...string[]],
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  let acquired = false;
  try {
    for (const key of keys) {
      await client.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [key]);
    }
    acquired = true;
    const result = await run(client);
    if (client.getTransactionStatus() !== "I") {
      throw new Error("session lock callback left an unfinished transaction");
    }
    return result;
  } finally {
    // 获取部分锁后超时也可能仍持锁，直接销毁该会话。
    const reusable = acquired && await unlockSession(client, keys);
    client.release(!reusable);
  }
}

const GLOBAL_STORAGE_LOCK = "storage-quota:global";

/** 全站维护只持配额锁，涉及单个用户时始终按全局、用户顺序加锁。 */
export function withStorageLocks<T>(
  userId: string | null,
  run: (client: PoolClient) => Promise<T>,
  options: { global?: boolean } = {},
): Promise<T> {
  if (userId === null) return withSessionLocks([GLOBAL_STORAGE_LOCK], run);
  const key = `storage-quota:${userId}`;
  return withSessionLocks(options.global === false ? [key] : [GLOBAL_STORAGE_LOCK, key], run);
}
