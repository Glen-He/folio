"use client";

import { useCallback, useState, type ComponentProps } from "react";
import { IconPlus } from "@/shared/ui/icons";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { ShareBoardsManager } from "./share-boards-manager";
import {
  DEFAULT_SHARE_FILTER,
  ShareFilterBar,
  type ShareFilterState,
} from "./share-filters";
import { ShareLinksManager } from "./share-links-manager";

type Props = Pick<
  ComponentProps<typeof ShareBoardsManager>,
  "initialBoards" | "reports" | "initialNow"
> &
  Pick<ComponentProps<typeof ShareLinksManager>, "rows">;

export function ShareManagement({ rows, ...boards }: Props) {
  const [tab, setTab] = useState<"boards" | "links">("boards");
  const [creating, setCreating] = useState(false);
  const [boardCount, setBoardCount] = useState(boards.initialBoards.length);
  const [boardsFilter, setBoardsFilter] =
    useState<ShareFilterState>(DEFAULT_SHARE_FILTER);
  const [linksFilter, setLinksFilter] =
    useState<ShareFilterState>(DEFAULT_SHARE_FILTER);
  const resetBoardsFilter = useCallback(
    () => setBoardsFilter(DEFAULT_SHARE_FILTER),
    [],
  );

  const links = tab === "links";
  const showFilter = links ? rows.length >= 4 : boardCount >= 4;

  return (
    <SegmentedControl
      value={tab}
      onChange={setTab}
      ariaLabel="分享方式"
      surface="canvas"
      className="w-full shrink-0 min-[460px]:w-56"
      options={[
        { value: "boards", label: "分享面板" },
        { value: "links", label: "分享链接" },
      ]}
      tabs={{
        // 保留两边的筛选、展开状态和正在填写的备注。
        keepMounted: true,
        renderBar: (list) => (
          <div
            data-share-toolbar
            className="mb-5 flex flex-wrap items-center justify-between gap-3"
          >
            {list}
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
              {showFilter && (
                <ShareFilterBar
                  scope={links ? "links" : "boards"}
                  value={links ? linksFilter : boardsFilter}
                  onChange={links ? setLinksFilter : setBoardsFilter}
                />
              )}
              {!links && (
                <button
                  type="button"
                  className="btn-primary shrink-0 max-[459px]:w-full"
                  onClick={() => setCreating(true)}
                >
                  <IconPlus className="size-3.5" />
                  新建面板
                </button>
              )}
            </div>
          </div>
        ),
        panels: {
          boards: (
            <ShareBoardsManager
              {...boards}
              filter={boardsFilter}
              onResetFilter={resetBoardsFilter}
              onBoardCountChange={setBoardCount}
              newOpen={creating}
              setNewOpen={setCreating}
            />
          ),
          links: (
            <ShareLinksManager
              initialNow={boards.initialNow}
              rows={rows}
              filter={linksFilter}
            />
          ),
        },
      }}
    />
  );
}
