"use client";

import { useState } from "react";
import { DayPicker } from "@daypicker/react";
import { zhCN } from "@daypicker/react/locale/zh-CN";
import { ControlPopover } from "../popover";
import {
  IconCalendar,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
} from "@/shared/ui/icons";

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toYMD(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseYMD(v: string) {
  const d = new Date(`${v}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 日期是本地日历值，往返表单时不进行 UTC 换日。 */
export function DatePicker({
  value,
  onChange,
  error,
  placeholder = "选择日期",
  className = "",
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState<"days" | "years">("days");
  const selected = parseYMD(value) ?? undefined;
  const [month, setMonth] = useState(() => selected ?? new Date());
  const year = month.getFullYear();
  const yearPage = Math.floor(year / 12) * 12;

  function moveMonth(delta: number) {
    setMonth(
      (current) =>
        new Date(current.getFullYear(), current.getMonth() + delta, 1),
    );
  }

  return (
    <div className={className}>
      <ControlPopover
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setMonth(selected ?? new Date());
            setPicker("days");
          }
          setOpen(next);
        }}
        initialFocus={false}
        label="选择日期"
        className="date-pop"
        trigger={
          <button
            type="button"
            aria-label={ariaLabel}
            className={`project-input date-trigger ${error ? "project-input-error" : ""}`}
          >
            <span
              className={`min-w-0 flex-1 truncate tabular-nums ${value ? "" : "text-[var(--text-secondary)]"}`}
            >
              {value || placeholder}
            </span>
            <IconCalendar className="h-[17px] w-[17px]" />
          </button>
        }
      >
        <div className="date-pop-head">
          <button
            type="button"
            onClick={() =>
              picker === "days" ? moveMonth(-1) : moveMonth(-144)
            }
            aria-label={picker === "days" ? "上个月" : "上一组年份"}
            className="date-nav"
          >
            <IconChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setPicker((p) => (p === "days" ? "years" : "days"))}
            aria-label={picker === "days" ? "选择年份" : "返回日期选择"}
            className="date-pop-title"
          >
            {picker === "days" ? (
              <>
                {year} 年 {month.getMonth() + 1} 月
                <IconChevronDown className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                {yearPage} - {yearPage + 11}
                <IconChevronDown className="h-3.5 w-3.5 date-pop-title-flip" />
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => (picker === "days" ? moveMonth(1) : moveMonth(144))}
            aria-label={picker === "days" ? "下个月" : "下一组年份"}
            className="date-nav"
          >
            <IconChevronRight className="h-4 w-4" />
          </button>
        </div>
        {picker === "days" ? (
          <DayPicker
            mode="single"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- 仅在用户打开日历或选完年份后，由 DayPicker 定位到可操作日期。
            autoFocus
            required
            selected={selected}
            month={month}
            onMonthChange={setMonth}
            onSelect={(day) => {
              onChange(toYMD(day));
              setOpen(false);
            }}
            hideNavigation
            locale={zhCN}
            weekStartsOn={0}
            formatters={{ formatWeekdayName: (day) => WEEK[day.getDay()] }}
            classNames={{
              month_caption: "sr-only",
              month_grid: "date-month",
              weekdays: "date-week",
              weeks: "date-grid",
              week: "date-row",
              day_button: "date-day",
              today: "date-day-today",
              selected: "date-day-sel",
            }}
          />
        ) : (
          <div className="date-year-grid">
            {Array.from({ length: 12 }, (_, i) => yearPage + i).map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => {
                  setMonth(new Date(y, month.getMonth(), 1));
                  setPicker("days");
                }}
                className={`date-year ${y === selected?.getFullYear() ? "date-year-sel" : ""}`}
              >
                {y}
              </button>
            ))}
          </div>
        )}
      </ControlPopover>
    </div>
  );
}
