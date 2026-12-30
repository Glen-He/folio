import type { ReactNode } from "react";

/**
 * 平台统一页面页头：左侧主标题（可选辅助计数）+ 右侧轻量操作胶囊组。
 * 窄屏自动将右侧按钮组换行至下一行（右对齐），避免标题被挤压折断。
 */
export function PageHeader({
  title,
  meta,
  actions,
}: {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-[var(--header-gap)] flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="[overflow-wrap:anywhere] type-page-title tracking-[-0.02em] text-[var(--text-primary)]">
          {title}
        </h1>
        {meta}
      </div>
      {actions && (
        <div className="page-header-actions ml-auto mt-[2px] flex max-w-full flex-wrap items-center justify-end gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}
