"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { IconDocument } from "@/shared/ui/icons";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { DeleteReportDialog } from "@/features/reports/upload/delete-report-dialog";
import {
  formatStoragePercent,
  formatStorageSize,
  storageUsageLevel,
  storageUsagePercent,
} from "@/features/account/storage-format";

type StorageReportItem = {
  id: string;
  slug: string;
  title: string;
  date: string;
  tag: string;
  sizeBytes: number;
};

type SortMode = "size" | "date";

export function StorageManager({
  initialItems,
  maxBytes,
  maxProjectBytes,
  maxZipBytes,
}: {
  initialItems: StorageReportItem[];
  maxBytes: number;
  maxProjectBytes: number;
  maxZipBytes: number;
}) {
  const [items, setItems] = useState<StorageReportItem[]>(initialItems);
  const [sortMode, setSortMode] = useState<SortMode>("size");
  const [pending, setPending] = useState<StorageReportItem | null>(null);

  const usedBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.sizeBytes, 0),
    [items],
  );
  const remainingBytes = Math.max(0, maxBytes - usedBytes);
  const usagePct = storageUsagePercent(usedBytes, maxBytes);
  const usagePctLabel = formatStoragePercent(usedBytes, maxBytes);
  const usageLevel = storageUsageLevel(usedBytes, maxBytes);

  const sortedItems = useMemo(() => {
    const next = [...items];
    if (sortMode === "size") {
      next.sort(
        (a, b) => b.sizeBytes - a.sizeBytes || b.date.localeCompare(a.date),
      );
    } else {
      next.sort(
        (a, b) => b.date.localeCompare(a.date) || b.sizeBytes - a.sizeBytes,
      );
    }
    return next;
  }, [items, sortMode]);

  return (
    <>
      <div className="settings-stack">
        {/* ── 板块 1：空间概览（用量、进度条与配额边界）── */}
        <section>
          <h2 className="settings-group-title">空间概览</h2>
          <div className="settings-card px-6 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="tabular-nums">
                <span className="type-section-title text-[var(--text-primary)]">
                  {formatStorageSize(usedBytes)}
                </span>
                <span className="ml-1.5 type-body text-[var(--text-secondary)]">
                  / {formatStorageSize(maxBytes)}
                </span>
              </p>
              <p className="type-caption tabular-nums text-[var(--text-secondary)]">
                已用 {usagePctLabel} · 剩余 {formatStorageSize(remainingBytes)}
              </p>
            </div>

            <div
              className="storage-bar mt-3.5"
              role="progressbar"
              aria-label="存储空间用量"
              aria-valuenow={Math.round(usagePct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="storage-bar-fill"
                data-level={usageLevel}
                style={{
                  width: `${usedBytes > 0 ? Math.max(1.5, usagePct) : 0}%`,
                }}
              />
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 type-caption tabular-nums text-[var(--text-secondary)]">
              <span>共 {items.length} 份汇报</span>
              <span>
                单份汇报上限 {formatStorageSize(maxProjectBytes)} · 单次压缩包上限{" "}
                {formatStorageSize(maxZipBytes)}
              </span>
            </div>
          </div>
        </section>

        {/* ── 板块 2：空间占用明细（支持按大小 / 日期切换并直接删除释放空间）── */}
        <section>
          <div className="settings-group-header settings-group-header-flush">
            <h2 className="settings-group-title">空间占用明细</h2>
            {items.length > 1 && (
              <SegmentedControl
                value={sortMode}
                onChange={setSortMode}
                ariaLabel="排序方式"
                size="compact"
                surface="canvas"
                options={[
                  { value: "size", label: "按占用大小" },
                  { value: "date", label: "按日期" },
                ]}
              />
            )}
          </div>

          {sortedItems.length === 0 ? (
            <div className="settings-card px-6 py-12 text-center">
              <IconDocument
                strokeWidth={1.5}
                className="mx-auto h-10 w-10 text-[var(--icon-muted)]"
              />
              <p className="mt-3 type-subtitle text-[var(--text-primary)]">
                暂无已发布的汇报
              </p>
              <div className="mt-5">
                <Link href="/new-report" className="btn-pill-primary">
                  新建汇报
                </Link>
              </div>
            </div>
          ) : (
            <div className="settings-card">
              {sortedItems.map((item) => (
                <article key={item.id} className="settings-row">
                  <div className="settings-row-copy">
                    <div className="settings-row-title-line">
                      <Link
                        href={`/view/${item.slug}`}
                        className="settings-row-title truncate transition-colors title-action"
                      >
                        {item.title}
                      </Link>
                    </div>
                    <p className="settings-row-desc tabular-nums">
                      <span className="truncate">
                        {item.date}
                        {item.tag ? ` · ${item.tag}` : ""}
                      </span>
                    </p>
                  </div>

                  <div className="settings-row-control">
                    <span className="mr-2 type-caption tabular-nums text-[var(--text-secondary)]">
                      {formatStorageSize(item.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPending(item)}
                      className="btn-pill-danger"
                    >
                      删除
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {pending && (
        <DeleteReportDialog
          slug={pending.slug}
          onClose={() => setPending(null)}
          onDeleted={() => setItems((current) => current.filter((item) => item.id !== pending.id))}
        >
          即将删除「
          <span className="font-medium text-[var(--text-primary)]">{pending.title}</span>
          」（释放{" "}
          <span className="tabular-nums">{formatStorageSize(pending.sizeBytes)}</span>
          ），全部汇报文件、面板入口和分享链接将同时失效，此操作不可恢复。
        </DeleteReportDialog>
      )}
    </>
  );
}
