"use client";

import { useState } from "react";
import type {
  ReviewParentCommand,
  ReviewSectionOutline,
} from "@/features/reports/viewer/report-review-protocol";
import { IconContents, IconUndo } from "@/shared/ui/icons";
import { ActionMenu } from "@/shared/ui/action-menu";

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
  function navigate(command: ReviewParentCommand) {
    setAnchor(null);
    send(command);
  }

  return (
    <>
      <button
        type="button"
        aria-label="审阅目录"
        data-hint={inToolbar && !anchor ? "审阅目录" : undefined}
        title={inToolbar ? undefined : "审阅目录"}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        className={inToolbar ? "review-tool-icon-btn" : "review-icon-btn"}
        data-active={!!anchor}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        <IconContents className="size-4" />
      </button>
      {anchor && (
        <ActionMenu
          anchor={anchor}
          compact
          label="审阅目录"
          close={() => setAnchor(null)}
        >
          {canReturn && (
            <button
              role="menuitem"
              className="action-menu-item"
              onClick={() => navigate({ type: "return-position" })}
            >
              <IconUndo />
              返回刚才的位置
            </button>
          )}
          {sections.map(({ sectionTitle }, i) => (
            <button
              key={i}
              role="menuitem"
              aria-current={index === i}
              className="action-menu-item"
              onClick={() =>
                navigate({
                  type: "scroll-section",
                  sectionIndex: i,
                  sectionTitle,
                })
              }
            >
              <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                {String(i + 1).padStart(2, "0")}
              </span>
              {sectionTitle}
              {!!counts[i] && (
                <span
                  className="ml-auto shrink-0 type-badge"
                  aria-label={`待处理 ${counts[i]} 条`}
                >
                  {counts[i]}
                </span>
              )}
            </button>
          ))}
        </ActionMenu>
      )}
    </>
  );
}
