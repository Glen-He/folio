import {
  purgeExpiredDeletions,
  purgeExpiredPersonalSecurityData,
} from "@/features/account/account-deletion";
import { purgeExpiredSecurityRateLimits } from "@/infrastructure/database/rate-limit";
import { purgeStaleGuests } from "@/features/guest/guest-sandbox";
import { logger } from "@/infrastructure/logging/logger";
import { purgeOrphanedReportStorage, purgeTrash } from "@/features/reports/storage/report-storage";
import { db } from "@/infrastructure/database/client";

import { randomUUID } from "node:crypto";
import { withTaskLock } from "@/infrastructure/database/task-lock";
import { withExecution } from "@/infrastructure/logging/context";
import { purgeReportOperations } from "@/features/reports/upload/report-operation";
import { purgeReviewOperations } from "@/features/reviews/review-operation";
import { MAINTENANCE_INTERVAL_MS, GUEST_EXPIRY_INTERVAL_MS } from "./maintenance-health";

const fullTasks: [string, () => Promise<unknown>][] = [
  ["security-rate-limit-purge", purgeExpiredSecurityRateLimits],
  ["personal-security-data-purge", purgeExpiredPersonalSecurityData],
  ["expired-account-purge", purgeExpiredDeletions],
  ["trash-recovery", purgeTrash],
  ["orphaned-storage-purge", purgeOrphanedReportStorage],
  ["report-operation-purge", purgeReportOperations],
  ["review-operation-purge", purgeReviewOperations],
];
type MaintenanceResult = "ok" | "busy" | "failed";

async function run(
  name: "full" | "guest",
  interval: number,
  tasks: typeof fullTasks,
): Promise<MaintenanceResult> {
  return withExecution({ runId: randomUUID(), task: name }, async () => {
    try {
      return await withTaskLock<MaintenanceResult>("maintenance:" + name, async (signal) => {
        // 调度频率与互斥分开。计时器可能早几十毫秒到达，按当前调度周期去重。
        const claimed = await db.query(
          `INSERT INTO maintenance_state(name,last_started_at) VALUES ($1, NOW())
           ON CONFLICT(name) DO UPDATE SET last_started_at=NOW(),updated_at=NOW()
           WHERE maintenance_state.last_started_at IS NULL OR
             date_bin($2 * interval '1 millisecond',maintenance_state.last_started_at,timestamptz 'epoch')
              < date_bin($2 * interval '1 millisecond',NOW(),timestamptz 'epoch')`,
          [name, interval],
        );
        if (!claimed.rowCount) return "busy";
        const failures: string[] = [];
        for (const [task, action] of tasks) {
          signal.throwIfAborted();
          const start = performance.now();
          await withExecution({ task }, async () => {
            try {
              await action();
              logger.info("maintenance", "task completed", {
                durationMs: Math.round(performance.now() - start),
              });
            } catch (error) {
              failures.push(task);
              logger.error("maintenance", "task failed", error as Error, {
                durationMs: Math.round(performance.now() - start),
              });
            }
          });
        }
        signal.throwIfAborted();
        await db.query(
          `UPDATE maintenance_state SET last_error=$2,updated_at=NOW(),
             last_succeeded_at=CASE WHEN $2::text IS NULL THEN NOW() ELSE last_succeeded_at END
            WHERE name=$1`,
          [name, failures.join(", ") || null],
        );
        return failures.length ? "failed" : "ok";
      });
    } catch (error) {
      logger.error("maintenance", "maintenance run failed", error as Error);
      return "failed";
    }
  });
}

export function runMaintenance() {
  return run("full", MAINTENANCE_INTERVAL_MS, fullTasks);
}

let started = false;
export function startMaintenanceScheduler() {
  if (started) return;
  started = true;
  const guests = () => run("guest", GUEST_EXPIRY_INTERVAL_MS, [["guest-expiry", purgeStaleGuests]]);
  void runMaintenance();
  void guests();
  setInterval(runMaintenance, MAINTENANCE_INTERVAL_MS).unref();
  setInterval(guests, GUEST_EXPIRY_INTERVAL_MS).unref();
}
