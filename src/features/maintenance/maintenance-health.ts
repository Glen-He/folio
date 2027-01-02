export const MAINTENANCE_INTERVAL_MS = 15 * 60 * 1000;
// 允许两个调度周期的抖动；首次启动同样享有明确且有限的宽限期。
export const GUEST_EXPIRY_INTERVAL_MS = 60_000;

/** 失败立即降级，失联超时降级；仅新实例首次维护允许启动宽限。 */
export function isMaintenanceHealthy(
  state: { last_succeeded_at: Date | null; last_error: string | null } | undefined,
  now = Date.now(),
  uptimeSeconds = process.uptime(),
  interval = MAINTENANCE_INTERVAL_MS,
): boolean {
  if (state?.last_error) return false;
  if (state?.last_succeeded_at) return now - state.last_succeeded_at.getTime() <= 3 * interval;
  return uptimeSeconds * 1000 <= 3 * interval;
}
