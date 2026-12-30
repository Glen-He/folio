import type { ReactNode } from "react";

/** 文档与指南页统一章节标题：白卡本身已分隔章节，标题保持纯净无装饰圆片 */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-5 type-section-title text-[var(--text-primary)]">
      {children}
    </h2>
  );
}

/** 文档页内有明确先后顺序的步骤序号圆片（仅用于真正按顺序执行的步骤，不与章节标题叠用） */
export function StepBadge({
  step,
  className = "",
}: {
  step: number;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex h-5 w-5 shrink-0 select-none items-center justify-center rounded-full bg-[var(--accent-soft)] type-compact tabular-nums text-[var(--accent-text)] ${className}`}
    >
      {step}
    </span>
  );
}
