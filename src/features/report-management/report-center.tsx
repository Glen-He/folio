"use client";

import { Shortcuts } from "./quick-look";
import {
  remainingTerms,
  matchFragment,
  type ReportMatch,
} from "@/features/reports/data/report-query";
import { tagSurfaceColor, tagTextColor } from "@/features/reports/tag-colors";
import { uploadErrorCopy } from "@/features/reports/upload/upload-errors";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyIconButton } from "@/shared/ui/copy-feedback-button";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import {
  IconClose,
  IconEdit,
  IconMessageSquare,
  IconPlus,
  IconSearch,
  IconShare,
  IconTrash,
} from "@/shared/ui/icons";
import { Modal } from "@/shared/ui/modal/modal";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { ShareModal } from "@/features/sharing/share-modal";
import { ReportCardLink } from "@/features/reports/report-card-link";
import {
  SortableReportList,
  type SortableReportCardOptions,
} from "@/features/report-management/board/report-sortable-list";
import { OtpCodeInput } from "@/features/auth/otp-code-input";
import type { ReportCardView as Report } from "@/features/reports/data/report-cards";

// 搜索工具栏：居中；即时过滤（Spotlight 式，输入停顿 300ms 自动生效），
// 回车立即提交；叉叉清除搜索
export function Toolbar({
  ready,
  draft,
  account,
  reports,
  tag,
  clearTag,
  setDraft,
  onSearch,
  clear,
}: {
  ready: boolean;
  draft: string;
  account: string;
  reports: Report[];
  tag: string;
  clearTag: () => void;
  setDraft: (v: string) => void;
  onSearch: (q: string) => void;
  clear: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector('[role="dialog"]') ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,[contenteditable]"))
      )
        return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const searchRef = useRef(onSearch);
  useEffect(() => {
    searchRef.current = onSearch;
  }, [onSearch]);

  // 输入停顿后再检索正文，回车立即提交。
  useEffect(() => {
    const t = setTimeout(() => searchRef.current(draft.trim()), 300);
    return () => clearTimeout(t);
  }, [draft]);

  function submit() {
    searchRef.current(draft.trim());
  }

  return (
    <div className="flex justify-center">
      <div className="flex w-[604px] max-w-full items-center gap-4">
        <div
          className="relative min-w-0 flex-1"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
          }}
        >
          <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--icon-muted)]" />
          <input
            type="text"
            ref={input}
            onFocus={() => setFocused(true)}
            onClick={() => setFocused(true)}
            aria-label="搜索汇报"
            readOnly={!ready}
            maxLength={120}
            placeholder={tag ? "搜索" : "搜索汇报或来源"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape") {
                setFocused(false);
                if (!draft) clearTag();
                clear();
              }
              if (e.key === "Enter") {
                setFocused(false);
                submit();
              }
            }}
            {...NO_AUTOFILL_INPUT_PROPS}
            className="h-[var(--field-height)] w-full rounded-full border border-[var(--border)] bg-[var(--surface)] pl-10 pr-10 type-input text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)]"
          />
          {draft !== "" && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => {
                input.current?.focus({ preventScroll: true });
                clear();
              }}
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[var(--icon-muted)] transition-colors hover:bg-[var(--control-hover)] hover:text-[var(--text-primary)]"
            >
              <IconClose className="h-[15px] w-[15px]" />
            </button>
          )}
          {focused && !draft && !tag && (
            <Shortcuts
              account={account}
              reports={reports}
              trigger={input}
              dismiss={() => setFocused(false)}
            />
          )}
        </div>
        {tag && (
          <button
            className="btn-light max-w-[36%]"
            aria-label={"移除标签 " + tag}
            onClick={clearTag}
          >
            <span className="truncate">{tag}</span>
            <IconClose className="size-4 shrink-0" />
          </button>
        )}
        <NewProjectButton />
      </div>
    </div>
  );
}

function NewProjectButton() {
  return (
    <Link
      href="/new-report"
      aria-label="新建汇报"
      className="btn-primary btn-field-icon shrink-0"
    >
      <IconPlus className="size-5" />
    </Link>
  );
}

function ShareIcon({ r }: { r: Report }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        draggable={false}
        onClick={() => setOpen(true)}
        aria-label={`分享 ${r.title}`}
        className="absolute right-14 bottom-4 z-[var(--z-card-action)] flex h-8 w-8 translate-y-1 items-center justify-center rounded-full text-[var(--icon-muted)] opacity-0 transition-all hover:bg-[var(--control-hover)] hover:text-[var(--text-primary)] focus-visible:translate-y-0 focus-visible:opacity-100 group-hover/report-card:translate-y-0 group-hover/report-card:opacity-100 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100 max-sm:translate-y-0 max-sm:opacity-100"
      >
        <IconShare className="h-[15px] w-[15px]" />
      </button>
      <ShareModal
        open={open}
        onClose={() => setOpen(false)}
        slug={r.slug}
        title={r.title}
      />
    </>
  );
}

// 删除确认弹窗：输入弹窗内展示的随机 6 位数字才可执行（高破坏性操作的强确认）
function DeleteIcon({ r }: { r: Report }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  // 输入与本次随机码完全一致才放开删除按钮
  const confirmed = typed === code && code !== "";

  // 打开弹窗时生成新的 6 位随机码并清空上次输入
  function showModal() {
    setCode(String(Math.floor(100000 + Math.random() * 900000)));
    setTyped("");
    setError("");
    setOpen(true);
  }

  async function remove() {
    if (deleting || !confirmed) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/reports/${r.slug}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? uploadErrorCopy("DELETE_FAILED"));
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("网络异常，请重试");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        draggable={false}
        onClick={showModal}
        aria-label={`删除 ${r.title}`}
        className="absolute right-24 bottom-4 z-[var(--z-card-action)] flex h-8 w-8 translate-y-1 items-center justify-center rounded-full text-[var(--icon-muted)] opacity-0 transition-all hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)] focus-visible:translate-y-0 focus-visible:opacity-100 group-hover/report-card:translate-y-0 group-hover/report-card:opacity-100 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100 max-sm:translate-y-0 max-sm:opacity-100"
      >
        <IconTrash className="h-[15px] w-[15px]" />
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="删除汇报"
        busy={deleting}
      >
        <p className="type-body text-[var(--text-body)]">
          即将删除
          <span className="font-medium text-[var(--text-primary)]">
            「{r.title}」
          </span>
          及其全部文件、面板入口与分享链接，此操作不可恢复。
        </p>
        <p className="mt-4 type-caption text-[var(--text-secondary)]">
          请输入验证码{" "}
          <span className="inline-flex items-center font-medium tabular-nums text-[var(--text-primary)]">
            {code}
            <CopyIconButton
              text={code}
              label="复制验证码"
              copiedLabel="验证码已复制"
              onCopyError={() => setError("复制失败，请稍后重试")}
            />
          </span>{" "}
          确认删除：
        </p>
        <OtpCodeInput
          value={typed}
          onValueChange={(value) => {
            setTyped(value);
            setError("");
          }}
          placeholder="输入上方 6 位验证码"
          autoComplete="off"
          aria-label="删除汇报验证码"
          aria-invalid={Boolean(error)}
          className={`input input-row mt-2 tabular-nums tracking-[0.2em] placeholder:tracking-normal ${error ? "input-error" : ""}`}
        />
        {/* 错误行固定占位，避免出现时布局跳动 */}
        <p role="alert" className="mt-2 field-message">
          {error}
        </p>
        <div className="modal-actions">
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={deleting}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={!confirmed || deleting}
            className="btn-danger"
          >
            <StableButtonLabel
              active={deleting ? "删除中…" : "删除"}
              states={["删除", "删除中…"]}
            />
          </button>
        </div>
      </Modal>
    </>
  );
}

function ReportCard({
  r,
  match,
  q,
  onTag,
  activeSession,
  canDrag,
  dragActivatorRef,
  suppressHover,
}: {
  r: Report;
  q: string;
  onTag: (tag: string) => void;
  match?: { query: string; snippets: ReportMatch[] };
} & Pick<
  SortableReportCardOptions,
  "activeSession" | "canDrag" | "dragActivatorRef" | "suppressHover"
>) {
  function hitUrl(index: number) {
    const base = "/view/" + r.slug;
    if (!match || r.displayMode !== "frame") return base;
    const hit = match.snippets
      .slice(0, index)
      .filter((s) => !s.entryId && !s.sourceId).length;
    return base + matchFragment(match.snippets[index], match.query, hit);
  }
  const [showHits, setShowHits] = useState(false);
  const hoverEnabled = !activeSession && !suppressHover;
  return (
    <div
      data-report-slug={r.slug}
      className={`${hoverEnabled ? "group/report-card" : ""} report-card-touch-shell relative transition-transform duration-200 motion-reduce:transition-none ${
        hoverEnabled ? "hover:-translate-y-0.5" : ""
      }`}
    >
      <ReportCardLink
        report={r}
        href={hitUrl(0)}
        snippet={match?.snippets[0].snippet}
        hideSummary={
          !!match && match.snippets.length > 1 && r.displayMode === "frame"
        }
        query={q}
        tagButton
        draggable={canDrag}
        dragActivatorRef={dragActivatorRef}
      />
      {match && match.snippets.length > 1 && r.displayMode === "frame" && (
        <>
          <div className="absolute inset-x-5 bottom-[60px] z-[var(--z-card-action)] flex items-end gap-2 bg-[var(--surface)]">
            <div className="grid min-w-0 flex-1 gap-[var(--option-gap)]">
              {match.snippets.slice(0, 2).map((s, i) => (
                <Link
                  key={i}
                  className="justify-self-start max-w-full truncate type-caption text-[var(--text-body)] title-action"
                  href={hitUrl(i)}
                >
                  {i + 1} · {s.snippet}
                </Link>
              ))}
            </div>
            {match.snippets.length > 2 && (
              <button
                type="button"
                onClick={() => setShowHits(true)}
                className="shrink-0 btn-action type-control-sm"
                aria-label="更多命中片段"
              >
                更多
              </button>
            )}
          </div>
          {showHits && (
            <Modal open title={r.title} onClose={() => setShowHits(false)}>
              <ol className="grid gap-[var(--option-gap)]">
                {match.snippets.map((s, i) => (
                  <li key={i}>
                    <Link
                      className="flex gap-2 rounded-[var(--radius-inline)] px-3 py-2 type-caption hover:bg-[var(--control-hover)]"
                      href={hitUrl(i)}
                    >
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {i + 1}
                      </span>
                      <span className="break-all">{s.snippet}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Modal>
          )}
        </>
      )}
      <button
        type="button"
        aria-label={"筛选标签 " + r.tag}
        onClick={() => onTag(r.tag)}
        className="absolute top-5 left-5 z-[var(--z-card-action)] max-w-[46%] truncate rounded-full px-3 py-0.5 type-badge transition-[filter] duration-150 hover:brightness-[0.94]"
        style={{ backgroundColor: tagSurfaceColor(r.tagColor), color: tagTextColor(r.tagColor) }}
      >
        {r.tag}
      </button>
      {r.openReviewCount && r.openReviewCount > 0 ? (
        <Link
          href={`/view/${r.slug}?reviews=1`}
          draggable={false}
          aria-label={`${r.title} 有 ${r.openReviewCount} 条待处理批注`}
          className="report-card-review-pill absolute bottom-5 left-5 z-[var(--z-card-action)]"
        >
          <IconMessageSquare className="h-[13px] w-[13px] shrink-0" />
          <span>{r.openReviewCount} 条待处理</span>
        </Link>
      ) : null}
      {/* 源码顺序 = Tab 顺序，刻意与视觉从左到右一致（删除 → 分享 → 编辑） */}
      <DeleteIcon r={r} />
      <ShareIcon r={r} />
      <Link
        href={`/edit/${r.slug}`}
        draggable={false}
        aria-label={`编辑 ${r.title}`}
        className="absolute bottom-4 right-4 z-[var(--z-card-action)] flex h-8 w-8 translate-y-1 items-center justify-center rounded-full text-[var(--icon-muted)] opacity-0 transition-all hover:bg-[var(--control-hover)] hover:text-[var(--text-primary)] focus-visible:translate-y-0 focus-visible:opacity-100 group-hover/report-card:translate-y-0 group-hover/report-card:opacity-100 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100 max-sm:translate-y-0 max-sm:opacity-100"
      >
        <IconEdit className="h-[15px] w-[15px]" />
      </Link>
    </div>
  );
}

// 数据区组件：日期倒序；同一天内支持手动排序，也可跨日期拖动并自动改日期。
export function ReportList({
  reports,
  filtered,
  q,
  bodyMatches,
  onTag,
}: {
  reports: Report[];
  filtered: boolean;
  q: string;
  bodyMatches?: Record<string, ReportMatch[]>;
  onTag: (tag: string) => void;
}): ReactNode {
  const identity = reports
    .map((report, index) => `${index}:${report.slug}:${report.date}`)
    .join("\0");
  return (
    <SortableReportList
      key={identity}
      reports={reports}
      filtered={filtered}
      loading={!!q && !bodyMatches}
      renderCard={(report, options) => (
        <ReportCard
          key={report.slug}
          r={report}
          q={q}
          onTag={onTag}
          match={
            bodyMatches?.[report.slug]
              ? {
                  query: remainingTerms(report, q)[0] ?? q.split(/\s+/)[0]!,
                  snippets: bodyMatches[report.slug],
                }
              : undefined
          }
          {...options}
        />
      )}
    />
  );
}
