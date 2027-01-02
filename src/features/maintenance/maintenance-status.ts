import { db } from "@/infrastructure/database/client";
import { GUEST_EXPIRY_INTERVAL_MS, isMaintenanceHealthy } from "./maintenance-health";

export async function maintenanceStatus() {
  const { rows } = await db.query<{
    name: string;
    last_succeeded_at: Date | null;
    last_error: string | null;
  }>("SELECT name,last_succeeded_at,last_error FROM maintenance_state WHERE name IN ('full','guest')");
  const full = rows.find((row) => row.name === "full");
  const guest = rows.find((row) => row.name === "guest");
  const now = Date.now();
  const uptime = process.uptime();
  return {
    healthy:
      isMaintenanceHealthy(full, now, uptime) &&
      isMaintenanceHealthy(guest, now, uptime, GUEST_EXPIRY_INTERVAL_MS),
    lastSucceededAt: full?.last_succeeded_at ?? null,
    ageSeconds: full?.last_succeeded_at
      ? Math.max(0, Math.round((now - full.last_succeeded_at.getTime()) / 1000))
      : null,
    guestLastSucceededAt: guest?.last_succeeded_at ?? null,
  };
}
