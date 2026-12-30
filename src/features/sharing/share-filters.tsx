"use client";

import { Children, useState, type ReactNode } from "react";
import { SearchField } from "@/shared/ui/search-field";
import { SelectMenu } from "@/shared/ui/select-menu";

export type ShareFilterState = {
  text: string;
  status: string;
  order: string;
};

export const DEFAULT_SHARE_FILTER: ShareFilterState = {
  text: "",
  status: "全部状态",
  order: "最近创建",
};

const STATUS_OPTIONS = ["全部状态", "生效中", "已暂停", "已过期"].map(
  (value) => ({ value, label: value }),
);

const ORDER_OPTIONS = ["最近创建", "最早创建", "最近到期", "按名称"].map(
  (value) => ({ value, label: value }),
);

export function applyShareFilter<T>(
  rows: T[],
  filter: ShareFilterState,
  fields: (r: T) => string[],
  status: (r: T) => string,
  expiry: (r: T) => string | null,
) {
  const active = rows.length >= 4 ? filter : DEFAULT_SHARE_FILTER;
  const terms = active.text.trim().toLowerCase().split(/\s+/);
  const list = rows.filter(
    (r) =>
      (active.status === DEFAULT_SHARE_FILTER.status ||
        status(r) === active.status) &&
      terms.every((s) => fields(r).join(" ").toLowerCase().includes(s)),
  );
  if (active.order === "最早创建") list.reverse();
  if (active.order === "按名称")
    list.sort((a, b) => fields(a)[0].localeCompare(fields(b)[0], "zh"));
  if (active.order === "最近到期") {
    const time = (r: T) => (expiry(r) ? Date.parse(expiry(r)!) : Infinity);
    list.sort((a, b) => time(a) - time(b));
  }
  return { list, searching: Boolean(active.text.trim()) };
}

export function ShareFilterBar({
  scope,
  value,
  onChange,
}: {
  scope: "boards" | "links";
  value: ShareFilterState;
  onChange: (next: ShareFilterState) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
      <SearchField
        variant="toolbar"
        className="min-w-0 w-full sm:w-auto sm:min-w-[200px] sm:max-w-[280px] sm:flex-1"
        ariaLabel="搜索分享"
        placeholder={scope === "boards" ? "搜索面板或汇报" : "搜索汇报或备注"}
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
      />
      <div className="min-w-[116px] flex-1 sm:flex-none">
        <SelectMenu
          id={`${scope}-status`}
          variant="toolbar"
          active={value.status !== DEFAULT_SHARE_FILTER.status}
          value={value.status}
          onChange={(status) => onChange({ ...value, status })}
          options={STATUS_OPTIONS}
        />
      </div>
      <div className="min-w-[116px] flex-1 sm:flex-none">
        <SelectMenu
          id={`${scope}-order`}
          variant="toolbar"
          active={value.order !== DEFAULT_SHARE_FILTER.order}
          value={value.order}
          onChange={(order) => onChange({ ...value, order })}
          options={ORDER_OPTIONS}
        />
      </div>
    </div>
  );
}

export function ShareGroup({
  children,
  searching,
}: {
  children: ReactNode;
  searching: boolean;
}) {
  const [expanded, set] = useState(false);
  const list = Children.toArray(children);
  const short = list.length > 3 && !searching;
  return (
    <div className="mt-4 border-t border-[var(--border-subtle)]">
      <div className="divide-y divide-[var(--border-subtle)]">
        {short && !expanded ? list.slice(0, 3) : list}
      </div>
      {short && (
        <button
          type="button"
          className="btn-action mt-2 type-control-sm"
          aria-expanded={expanded}
          onClick={() => set(!expanded)}
        >
          {expanded ? "收起" : "展开全部（" + list.length + "）"}
        </button>
      )}
    </div>
  );
}
