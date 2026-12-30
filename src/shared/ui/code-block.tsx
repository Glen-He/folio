"use client";

import { CopyPillButton } from "@/shared/ui/copy-feedback-button";

/**
 * 统一文档代码块：柔和浅灰容器 + 顶栏标题 + 一键复制胶囊按钮。
 * 供制作指南 Prompt 模板与 API 使用说明命令示例共同复用。
 */
export function CodeBlock({
  label,
  code,
}: {
  label: string;
  code: string;
}) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-control)] bg-[var(--surface-sunken)]">
      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <span className="min-w-0 [overflow-wrap:anywhere] type-label text-[var(--text-secondary)]">{label}</span>
        <CopyPillButton
          text={code}
          label="复制"
          className="btn-pill-sm btn-pill-sunken btn-pill-short"
        />
      </div>
      <pre className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere] px-5 pb-[18px] font-mono type-code text-[var(--text-primary)]">
        {code}
      </pre>
    </div>
  );
}
