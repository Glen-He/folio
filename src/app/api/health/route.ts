import { traceRoute } from "@/infrastructure/logging/trace-route";
import { maintenanceStatus } from "@/features/maintenance/maintenance-status";
import { logger } from "@/infrastructure/logging/logger";
import { constants, promises as fs } from "node:fs";
import { REPORT_DATA_DIR } from "@/features/reports/storage/report-storage";
import { availableBytes, STORAGE_MIN_FREE_BYTES } from "@/features/reports/storage/storage-capacity";

export const GET = traceRoute("GET /api/health", async function GET() {
  try {
    const [maintenance, freeBytes] = await Promise.all([
      maintenanceStatus(),
      (async () => {
        await fs.access(REPORT_DATA_DIR, constants.R_OK | constants.W_OK);
        return availableBytes(REPORT_DATA_DIR);
      })(),
    ]);
    if (freeBytes < STORAGE_MIN_FREE_BYTES) throw new Error("storage low");
    const { healthy, ...details } = maintenance;
    return Response.json(
      { status: healthy ? "ok" : "degraded", maintenance: details },
      { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    // 健康探测失败需要留下排查线索；响应体仍只暴露整体状态。
    logger.error("health", "health check failed", error as Error);
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
});
