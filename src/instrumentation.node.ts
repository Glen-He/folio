/** 执行仅属于 Node.js 服务器的启动校验、迁移与维护调度。 */
export async function registerNodeRuntime() {
  const { validateRuntimeEnvironment } = await import(
    "@/infrastructure/environment/validate"
  );
  // 环境契约 fail fast：缺变量/短密钥直接拒绝启动，而不是
  // 等某个用户第一次触发相关功能时才返回 500。
  validateRuntimeEnvironment();
  const { initializeSchema } = await import("@/infrastructure/database/migrations");
  await initializeSchema(async () => {
    const { auth } = await import("@/features/auth/auth");
    const context = await auth.$context;
    await context.runMigrations();
  });
  const { validateReportStorageConfiguration } = await import(
    "@/features/reports/storage/report-storage"
  );
  await validateReportStorageConfiguration();
  const { validateDemoTemplates } = await import(
    "@/features/guest/guest-sandbox"
  );
  await validateDemoTemplates();
  // 全量磁盘核对刻意不放在就绪路径上：调度器
  // （外部定时任务走 /api/internal/maintenance）在服务接收流量后、
  // 持有数据库租约时才执行。
  const { startMaintenanceScheduler } = await import(
    "@/features/maintenance/scheduler"
  );
  startMaintenanceScheduler();
}
