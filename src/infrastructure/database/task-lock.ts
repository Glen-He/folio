import { Client } from "pg";
import { serverEnv } from "@/infrastructure/environment/server";

/** 独立会话贯穿整轮任务，不挤占业务池。会话结束自动释放，断连后停止领取后续任务。 */
export async function withTaskLock<T>(
  name: string,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T | "busy"> {
  const client = new Client({
    connectionString: serverEnv.DATABASE_URL,
    connectionTimeoutMillis: 10000,
    statement_timeout: serverEnv.DB_QUERY_TIMEOUT_MS,
    keepAlive: true,
  });
  const controller = new AbortController();
  client.on("error", (error) => controller.abort(error));
  try {
    await client.connect();
    const {
      rows: [lock],
    } = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired",
      ["task:" + name],
    );
    if (!lock.acquired) return "busy";
    return await run(controller.signal);
  } finally {
    await client.end();
  }
}
