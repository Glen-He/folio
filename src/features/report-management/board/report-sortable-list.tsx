"use client";

import {
  Accessibility,
  AutoScroller,
  Feedback,
  KeyboardSensor,
  PointerActivationConstraints,
  PointerSensor,
} from "@dnd-kit/dom";
import {
  DragDropProvider,
  type DragEndEvent,
  type DragStartEvent,
  useDragOperation,
  useDroppable,
} from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import {
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { EmptyState } from "@/features/report-management/board/empty-state";
import {
  moveReportToDateIndex,
  reportDate,
  sameReportOrder,
} from "@/features/report-management/board/report-drag-layout";
import { ReportTouchSensor } from "@/features/report-management/board/report-touch-sensor";
import type { ReportCardView as Report } from "@/features/reports/data/report-cards";

const REPORT_MOTION_DURATION_MS = 260;
const REPORT_MOTION_EASING = "cubic-bezier(0.25, 1, 0.5, 1)";

function monthLabel(key: string): string {
  const [year, month] = key.split("-");
  return `${year} 年 ${parseInt(month, 10)} 月`;
}

export type SortableReportCardOptions = {
  activeSession: boolean;
  canDrag: boolean;
  dragActivatorRef?: (element: HTMLElement | null) => void;
  suppressHover: boolean;
};

type RenderCard = (
  report: Report,
  options: SortableReportCardOptions,
) => ReactNode;

type DayGroup = { key: string; items: Report[] };
type MonthGroup = { key: string; days: DayGroup[] };
type SuppressedHover = {
  slug: string;
  x: number;
  y: number;
} | null;

function mouseReleasePoint(
  event: DragEndEvent,
): { x: number; y: number } | null {
  const activator = event.operation.activatorEvent;
  const release = event.nativeEvent;
  if (
    typeof PointerEvent === "undefined" ||
    !(activator instanceof PointerEvent) ||
    activator.pointerType !== "mouse" ||
    !(release instanceof PointerEvent)
  ) {
    return null;
  }
  return { x: release.clientX, y: release.clientY };
}

function groupReports(items: Report[]): MonthGroup[] {
  const months = new Map<string, MonthGroup>();
  for (const item of items) {
    const date = reportDate(item);
    const monthKey = date.slice(0, 7);
    const month = months.get(monthKey) ?? { key: monthKey, days: [] };
    let day = month.days.at(-1);
    if (!day || day.key !== date) {
      day = { key: date, items: [] };
      month.days.push(day);
    }
    day.items.push(item);
    months.set(monthKey, month);
  }
  return [...months.values()];
}

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeMotion(notify: () => void) {
  const media = window.matchMedia(MOTION_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

// 拖拽结束事件先于落位动画。等引擎归还节点后，React 才能提交新的列表顺序。
function DropCompletion({ onComplete }: { onComplete: () => void }) {
  const { source } = useDragOperation();
  useLayoutEffect(() => {
    if (!source) onComplete();
  }, [source, onComplete]);
  return null;
}

function SortableReportCard({
  report,
  date,
  index,
  activeSession,
  canDrag,
  suppressHover,
  clearSuppressedHover,
  reducedMotion,
  renderCard,
}: {
  report: Report;
  date: string;
  index: number;
  activeSession: boolean;
  canDrag: boolean;
  suppressHover: boolean;
  clearSuppressedHover: () => void;
  reducedMotion: boolean;
  renderCard: RenderCard;
}) {
  const { ref, handleRef, sortable, isDragSource, isDragging, isDropping } =
    useSortable({
      id: report.slug,
      index,
      group: date,
      type: "report",
      accept: "report",
      data: { slug: report.slug, title: report.title },
      disabled: !canDrag,
      transition: reducedMotion
        ? null
        : {
            duration: REPORT_MOTION_DURATION_MS,
            easing: REPORT_MOTION_EASING,
          },
    });
  const projectedDate =
    isDragSource && sortable.group ? String(sortable.group) : date;
  const displayReport =
    projectedDate === reportDate(report)
      ? report
      : { ...report, date: projectedDate };

  return (
    <div
      ref={canDrag ? ref : undefined}
      data-report-dnd-slug={report.slug}
      data-report-card-date={projectedDate}
      data-report-hover-suppressed={suppressHover ? "true" : undefined}
      onPointerLeave={suppressHover ? clearSuppressedHover : undefined}
      className={`relative mb-5 rounded-[var(--radius-card)] will-change-transform ${
        isDragging || isDropping ? "z-[var(--z-modal)]" : "z-0"
      }`}
    >
      {renderCard(displayReport, {
        activeSession,
        canDrag,
        dragActivatorRef: canDrag ? handleRef : undefined,
        suppressHover,
      })}
    </div>
  );
}

function ReportDayBoundary({
  date,
  separated,
}: {
  date: string;
  separated: boolean;
}) {
  const { ref } = useDroppable({
    id: date,
    type: "day",
    accept: "report",
    collisionPriority: -1,
    data: { date },
  });

  if (!separated) {
    return (
      <div ref={ref} data-report-day={date} className="col-span-full h-0" />
    );
  }

  return (
    <div
      ref={ref}
      data-report-day={date}
      className="col-span-full mb-5 flex h-1 items-center justify-center gap-3"
    >
      <span className="h-px w-16 bg-[var(--border-subtle)]" />
      <span className="h-1 w-1 rounded-full bg-[var(--control-off)]" />
      <span className="h-px w-16 bg-[var(--border-subtle)]" />
    </div>
  );
}

export function SortableReportList({
  reports,
  filtered,
  searching,
  renderCard,
  onReorder,
}: {
  reports: Report[];
  filtered: boolean;
  searching: boolean;
  renderCard: RenderCard;
  onReorder: (next: Report[]) => void;
}): ReactNode {
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [suppressedHover, setSuppressedHover] = useState<SuppressedHover>(null);
  const draggedRef = useRef(false);
  const [pendingDrop, setPendingDrop] = useState<Report[] | null>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(MOTION_QUERY).matches,
    () => false,
  );

  const canDrag = !filtered && !searching;
  const groups = useMemo(() => groupReports(reports), [reports]);

  const sensors = useMemo(
    () => [
      PointerSensor.configure({
        preventActivation(event, source) {
          if (event.pointerType === "touch") return true;
          return (
            PointerSensor.defaults.preventActivation?.(event, source) ?? false
          );
        },
        activationConstraints: [new PointerActivationConstraints.Distance({ value: 7 })],
      }),
      ReportTouchSensor.configure({}),
      KeyboardSensor.configure({
        keyboardCodes: {
          start: ["Space"],
          cancel: ["Escape"],
          end: ["Space"],
          up: ["ArrowUp"],
          down: ["ArrowDown"],
          left: ["ArrowLeft"],
          right: ["ArrowRight"],
        },
      }),
    ],
    [],
  );

  const announcements = useMemo(
    () => ({
      dragstart({ operation: { source } }: DragStartEvent) {
        if (!source) return undefined;
        const report = reports.find(
          (item) => item.slug === String(source.id),
        );
        return report
          ? `已选中「${report.title}」。使用方向键移动，空格键确认位置，Esc 键取消。`
          : undefined;
      },
      dragover({ operation: { source } }: DragStartEvent) {
        if (!source || !isSortable(source)) return undefined;
        const report = reports.find(
          (item) => item.slug === String(source.id),
        );
        return report
          ? `「${report.title}」当前位于 ${String(source.group)} 第 ${source.index + 1} 位。`
          : undefined;
      },
      dragend({ operation: { source }, canceled }: DragEndEvent) {
        if (canceled) return "已取消移动，汇报回到原位置。";
        return source ? "汇报顺序已更新。" : undefined;
      },
    }),
    [reports],
  );

  function handleDragStart(event: DragStartEvent) {
    const source = event.operation.source;
    if (!source) return;
    setSuppressedHover(null);
    draggedRef.current = true;
    setActiveSlug(String(source.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    const source = event.operation.source;
    const snapshot = reports;
    const releasePoint =
      !event.canceled && source ? mouseReleasePoint(event) : null;
    setSuppressedHover(
      releasePoint && source
        ? { slug: String(source.id), ...releasePoint }
        : null,
    );
    setPendingDrop(event.canceled || !source || !isSortable(source)
      ? snapshot
      : moveReportToDateIndex(snapshot, String(source.id), String(source.group), source.index));
  }

  function completeDrop() {
    setPendingDrop(null);
    setActiveSlug(null);
    if (pendingDrop && !sameReportOrder(reports, pendingDrop)) onReorder(pendingDrop);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!suppressedHover || event.pointerType !== "mouse") return;
    const dx = event.clientX - suppressedHover.x;
    const dy = event.clientY - suppressedHover.y;
    if (dx * dx + dy * dy >= 9) {
      setSuppressedHover(null);
    }
  }

  return (
    <div className="mt-16" aria-busy={searching}>
      {reports.length === 0 ? (
        <EmptyState
          icon="search"
          title="没有找到匹配的汇报"
        />
      ) : null}

      <DragDropProvider
        sensors={sensors}
        plugins={(defaults) => [
          ...defaults,
          Accessibility.configure({
            announcements,
            screenReaderInstructions: {
              draggable:
                "在汇报卡片上按空格键选中，使用方向键移动位置，再按空格键确认位置；按 Esc 键取消。",
            },
          }),
          AutoScroller.configure({
            acceleration: 12,
            threshold: { x: 0.12, y: 0.14 },
          }),
          Feedback.configure({
            dropAnimation: reducedMotion
              ? null
              : {
                  duration: REPORT_MOTION_DURATION_MS,
                  easing: REPORT_MOTION_EASING,
                },
            keyboardTransition: reducedMotion
              ? null
              : {
                  duration: REPORT_MOTION_DURATION_MS,
                  easing: REPORT_MOTION_EASING,
                },
          }),
        ]}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {pendingDrop && <DropCompletion onComplete={completeDrop} />}
        <div
          onPointerDownCapture={() => { draggedRef.current = false; }}
          onPointerMoveCapture={handlePointerMove}
          onClickCapture={(event) => {
            // 仅吞掉本次拖拽派生的点击，后续按下及键盘操作立即有效。
            if (draggedRef.current && event.detail > 0) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          className={`grid grid-cols-1 gap-x-5 md:grid-cols-2 lg:grid-cols-3 ${
            activeSlug ? "select-none" : ""
          }`}
        >
          {groups.flatMap((month, monthIndex) => [
            <h3
              key={`month:${month.key}`}
              className={`col-span-full mb-10 flex items-center gap-3 type-label text-[var(--text-secondary)] ${
                monthIndex > 0 ? "mt-5" : ""
              }`}
            >
              {monthLabel(month.key)}
              <span className="type-caption text-[var(--text-secondary)]">
                {month.days.reduce((count, day) => count + day.items.length, 0)}{" "}
                份
              </span>
              <span className="h-px flex-1 bg-[var(--border)]" />
            </h3>,
            ...month.days.flatMap((day, dayIndex) => [
              <ReportDayBoundary
                key={`day:${day.key}`}
                date={day.key}
                separated={dayIndex > 0}
              />,
              ...day.items.map((report, index) => (
                <SortableReportCard
                  key={report.slug}
                  report={report}
                  date={day.key}
                  index={index}
                  activeSession={activeSlug !== null}
                  canDrag={canDrag}
                  suppressHover={suppressedHover?.slug === report.slug}
                  clearSuppressedHover={() => setSuppressedHover(null)}
                  reducedMotion={reducedMotion}
                  renderCard={renderCard}
                />
              )),
            ]),
          ])}
        </div>
      </DragDropProvider>
    </div>
  );
}
