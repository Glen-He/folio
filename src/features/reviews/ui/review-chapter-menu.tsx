"use client";

import { useRef, useState } from "react";
import type {
  ReviewParentCommand,
  ReviewSectionOutline,
} from "@/features/reports/viewer/report-review-protocol";
import {
  IconChevronLeft,
  IconChevronRight,
  IconContents,
  IconUndo,
} from "@/shared/ui/icons";
import { ActionMenu } from "@/shared/ui/action-menu";

function padSectionNumber(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * 审阅目录入口与浮层：
 * - 在悬浮工具栏内复用演讲控场栏的 `[ ‹ 01 / 09 › ]` 翻页与页码入口，点击页码居中向上展开目录；
 * - 在侧栏标题行保留单枚目录图标按钮；浮层统一为纯白无框、顶部页签行、28 px 序号列表与底部返回行。
 */
export function ReviewChapterMenu({
  sections,
  inToolbar,
  counts,
  index,
  canReturn,
  send,
}: {
  sections: ReviewSectionOutline[];
  inToolbar: boolean;
  counts: number[];
  index: number;
  canReturn: boolean;
  send: (command: ReviewParentCommand) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const total = sections.length;
  const current = total > 0 ? Math.min(total - 1, Math.max(0, index)) : 0;
  const hasPrev = total > 0 && current > 0;
  const hasNext = total > 0 && current < total - 1;

  function navigate(command: ReviewParentCommand) {
    setAnchor(null);
    send(command);
  }

  function stepSection(delta: -1 | 1) {
    const nextIndex = current + delta;
    const target = sections[nextIndex];
    if (!target) return;
    navigate({
      type: "scroll-section",
      sectionIndex: nextIndex,
      sectionTitle: target.sectionTitle,
    });
  }

  return (
    <>
      {inToolbar ? (
        <div className="dock-group">
          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label="上一章节"
            data-hint={hasPrev ? "上一章" : undefined}
            disabled={!hasPrev}
            onClick={() => stepSection(-1)}
          >
            <IconChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="审阅目录"
            data-hint={!anchor ? "目录" : undefined}
            aria-haspopup="menu"
            aria-expanded={!!anchor}
            className="dock-counter type-control-sm tabular-nums"
            onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
          >
            {total > 0
              ? `${padSectionNumber(current + 1)} / ${padSectionNumber(total)}`
              : "—"}
          </button>
          <button
            type="button"
            className="review-tool-icon-btn"
            aria-label="下一章节"
            data-hint={hasNext ? "下一章" : undefined}
            disabled={!hasNext}
            onClick={() => stepSection(1)}
          >
            <IconChevronRight className="size-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-label="审阅目录"
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          className="review-icon-btn"
          data-active={!!anchor}
          onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
        >
          <IconContents className="size-4" />
        </button>
      )}
      {anchor && (
        <ActionMenu
          anchor={anchor}
          compact
          scrollRef={list}
          align={inToolbar ? "center" : "end"}
          offset={inToolbar ? 12 : 6}
          label="审阅目录"
          className="review-chapter-pop"
          close={() => setAnchor(null)}
        >
          <div className="reading-actions">
            <span className="review-chapter-tab type-control-sm">目录</span>
          </div>
          <div ref={list} className="reading-list option-list" data-density="compact">
            {sections.map(({ sectionTitle }, i) => (
              <button
                key={i}
                type="button"
                role="menuitem"
                aria-current={index === i}
                className="type-control-sm"
                onClick={() =>
                  navigate({
                    type: "scroll-section",
                    sectionIndex: i,
                    sectionTitle,
                  })
                }
              >
                <span className="tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {sectionTitle}
                {!!counts[i] && (
                  <span
                    className="ml-auto shrink-0 type-badge tabular-nums"
                    aria-label={`待处理 ${counts[i]} 条`}
                  >
                    {counts[i]}
                  </span>
                )}
              </button>
            ))}
            {!sections.length && (
              <span className="px-2.5 py-1 type-caption text-[var(--text-secondary)]">
                本篇没有章节标题
              </span>
            )}
          </div>
          {canReturn && (
            <div className="reading-actions">
              <button
                type="button"
                role="menuitem"
                className="type-control-sm"
                onClick={() => navigate({ type: "return-position" })}
              >
                <IconUndo className="size-4" />
                返回刚才的位置
              </button>
            </div>
          )}
        </ActionMenu>
      )}
    </>
  );
}
