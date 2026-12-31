"use client";

import { uploadFileKind } from "./upload-file";
import { MAX_ZIP_BYTES } from "../storage/storage-limits";
import { FilePreview } from "./file-preview";
import { useAnchoredPopover } from "@/shared/ui/use-anchored-popover";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CardHead } from "@/shared/ui/card-head";
import { DatePicker } from "@/shared/ui/date-picker/date-picker";
import {
  IconAlignLeft,
  IconCheck,
  IconChevronLeft,
  IconDocument,
  IconLightbulb,
  IconTag,
  IconUpload,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/page-header";
import { networkFailureCopy, uploadErrorCopy } from "./upload-errors";
import { LIMITS, charWeight } from "@/features/reports/upload/char-limit";
import {
  DEFAULT_TAG_COLOR,
  TAG_PALETTE,
  tagSwatchColor,
  type TagColor,
} from "@/features/reports/tag-colors";

import { SelectMenu } from "@/shared/ui/select-menu";
import type { DisplayMode } from "@/features/reports/display-mode";

export type ProjectFormValues = {
  displayMode: DisplayMode;
  title: string;
  date: string;
  tag: string;
  tagColor: TagColor;
  keywords: string;
  description: string;
};

const ICON_INFO = <IconDocument className="h-[19px] w-[19px]" />;
const ICON_TAG = <IconTag className="h-[19px] w-[19px]" />;
const ICON_DESC = <IconAlignLeft className="h-[19px] w-[19px]" />;
const ICON_FILE = <IconUpload className="h-[19px] w-[19px]" />;

function localDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

type Errors = {
  title?: string;
  date?: string;
  tag?: string;
  keywords?: string;
  description?: string;
  file?: string;
};

function formatSize(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

/**
 * 超限错误文案：输入时实时提示与提交拦截共用同一口径。
 * 名称/关键词/简介按字宽（汉字 1、半角 0.5），标签按字数。
 */
function fieldLimitError(
  field: "title" | "tag" | "keywords" | "description",
  v: string,
): string | undefined {
  switch (field) {
    case "title":
      return charWeight(v) > LIMITS.title
        ? uploadErrorCopy("META_TITLE_TOO_LONG", { max: LIMITS.title })
        : undefined;
    case "tag":
      return v.trim().length > LIMITS.tag
        ? uploadErrorCopy("META_TAG_TOO_LONG", { max: LIMITS.tag })
        : undefined;
    case "keywords":
      return charWeight(v) > LIMITS.keywords
        ? uploadErrorCopy("META_KEYWORDS_TOO_LONG", { max: LIMITS.keywords })
        : undefined;
    case "description":
      return charWeight(v) > LIMITS.description
        ? uploadErrorCopy("META_DESCRIPTION_TOO_LONG", {
            max: LIMITS.description,
          })
        : undefined;
  }
}

/**
 * 新建 / 编辑汇报共用的整页表单。
 * requireFile=true（新建）：必须上传 ZIP 或 HTML；
 * requireFile=false（编辑）：保留原汇报，可选更换。
 * onSubmit 返回错误文案（显示在汇报文件卡内），成功返回 null 并自行跳转。
 */
export function ProjectForm({
  impact,
  account,
  heading,
  initial,
  requireFile,
  submitLabel,
  submittingLabel,
  onSubmit,
}: {
  account: string;
  heading: string;
  impact?: { links: number; boards: number; open: number };
  initial?: Partial<ProjectFormValues>;
  requireFile: boolean;
  submitLabel: string;
  submittingLabel: string;
  onSubmit: (
    values: ProjectFormValues,
    file: File | null,
  ) => Promise<string | null>;
}) {
  const [displayMode, setDisplayMode] = useState<DisplayMode>(
    initial?.displayMode ?? "frame",
  );
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(() => initial?.date ?? localDateIso());
  const [tag, setTag] = useState(initial?.tag ?? "");
  const [tagColor, setTagColor] = useState(
    initial?.tagColor ?? DEFAULT_TAG_COLOR,
  );
  const [colorOpen, setColorOpen] = useState(false);
  const [keywords, setKeywords] = useState(initial?.keywords ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState("");
  // 指南入口带来源路径：从指南返回时回到当前页（新建/编辑），而不是固定回首页
  const pathname = usePathname();
  const router = useRouter();
  const [discard, setDiscard] = useState(false);
  const [missingFile, setMissingFile] = useState(false);
  const [ready, setReady] = useState(false);
  const key = "workspace:v1:form:" + account + ":" + pathname;
  const [original] = useState(() =>
    JSON.stringify({
      displayMode,
      title,
      date,
      tag,
      tagColor,
      keywords,
      description,
    }),
  );
  const serialized = JSON.stringify({
    displayMode,
    title,
    date,
    tag,
    tagColor,
    keywords,
    description,
  });
  const dirty = serialized !== original || !!file || missingFile;
  const done = useRef(false);
  function resetDraft() {
    done.current = true;
    try {
      sessionStorage.removeItem(key);
    } catch {}
  }
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const raw = JSON.parse(sessionStorage.getItem(key) ?? "null");
        if (
          raw &&
          Date.now() - raw.at < 86400000 &&
          (requireFile || raw.base === original)
        ) {
          const data = JSON.parse(raw.values);
          setTitle(data.title);
          setDate(data.date);
          setTag(data.tag);
          setTagColor(data.tagColor);
          setKeywords(data.keywords);
          setDisplayMode(data.displayMode);
          setDescription(data.description);
          setMissingFile(raw.file);
        }
      } catch {
      } finally {
        setReady(true);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [key, requireFile, original]);
  useEffect(() => {
    if (!ready || done.current) return;
    try {
      if (dirty)
        sessionStorage.setItem(
          key,
          JSON.stringify({
            base: original,
            values: serialized,
            at: Date.now(),
            file: !!file || missingFile,
          }),
        );
      else sessionStorage.removeItem(key);
    } catch {}
    if (!dirty) return;
    const protect = (e: BeforeUnloadEvent) => {
      if (!done.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [serialized, ready, dirty, key, file, missingFile, original]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const colorPanelRef = useRef<HTMLDivElement>(null);
  const colorTriggerRef = useRef<HTMLButtonElement | null>(null);
  useAnchoredPopover(colorTriggerRef, colorPanelRef, colorOpen, { align: "end" });

  useEffect(() => {
    if (!colorOpen) return;
    const panel = colorPanelRef.current;
    const trigger = colorTriggerRef.current;
    if (!panel || !trigger) return;
    function outside(event: Event) {
      const target = event.target as Node;
      if (!panel?.contains(target) && !trigger?.contains(target))
        setColorOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setColorOpen(false);
        colorTriggerRef.current?.focus({ preventScroll: true });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [colorOpen]);

  function acceptFile(f: File | null | undefined) {
    if (loading || !f) return;
    const error = !uploadFileKind(f)
      ? "请选择 ZIP 压缩包或 HTML 文件"
      : f.size > MAX_ZIP_BYTES
        ? uploadErrorCopy("FILE_TOO_LARGE", { max: MAX_ZIP_BYTES / 1024 / 1024 })
        : null;
    if (error) {
      setErrors((p) => ({ ...p, file: file ? error + "，已保留原选择" : error }));
      return;
    }
    setMissingFile(false);
    setFile(f);
    setErrors((p) => ({ ...p, file: undefined }));
  }

  function openPicker() {
    fileInputRef.current?.click();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading || !ready || done.current) return;

    const next: Errors = {};
    if (!title.trim()) next.title = "请输入汇报名称";
    if (!date) next.date = "请选择日期";
    // 长度超限：输入时已实时提示，这里统一拦截提交（含程序化绕过）
    next.title ??= fieldLimitError("title", title);
    next.tag ??= fieldLimitError("tag", tag);
    next.keywords ??= fieldLimitError("keywords", keywords);
    next.description ??= fieldLimitError("description", description);
    if ((requireFile || missingFile) && !file)
      next.file = "请上传汇报文件（ZIP 或 HTML）";
    setErrors(next);
    setSubmitError("");
    if (Object.values(next).some(Boolean)) {
      const form = e.currentTarget;
      requestAnimationFrame(() => {
        const first = form.querySelector<HTMLElement>(
          '[aria-invalid="true"], .date-trigger.project-input-error, [data-file-error="true"]',
        );
        first?.focus({ preventScroll: true });
        first?.scrollIntoView({ block: "center", behavior: "instant" });
      });
      return;
    }
    setColorOpen(false);
    setDrag(false);
    setLoading(true);
    try {
      const err = await onSubmit(
        {
          displayMode,
          title: title.trim(),
          date,
          tag: tag.trim(),
          tagColor,
          keywords: keywords.trim(),
          description: description.trim(),
        },
        file,
      );
      if (err) setSubmitError(err);
      else resetDraft();
    } catch {
      setSubmitError(networkFailureCopy(requireFile ? "create" : "update"));
    } finally {
      if (!done.current) setLoading(false);
    }
  }

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <div inert={loading}>
          <PageHeader
            title={heading}
            actions={
              <>
                <Link
                  href={`/guide?from=${encodeURIComponent(pathname)}`}
                  className="btn-light"
                >
                  <IconLightbulb className="h-[15px] w-[15px]" />
                  制作指南
                </Link>
                <Link href="/home" className="btn-light">
                  <IconChevronLeft className="h-[15px] w-[15px]" />
                  返回
                </Link>
              </>
            }
          />
        </div>
        <form
          onSubmit={handleSubmit}
          noValidate
          aria-busy={loading}
          onDragOver={(e) => {
            if (loading) e.preventDefault();
          }}
          onDrop={(e) => {
            if (loading) e.preventDefault();
          }}
        >
          <fieldset
            disabled={loading}
            inert={loading}
            className="project-grid min-w-0"
          >
            {/* ── 基本信息 ── */}
            <section className="project-card">
              <CardHead icon={ICON_INFO} title="基本信息" />
              <div className="project-field">
                <label className="project-label" htmlFor="np-title">
                  汇报名称<span className="project-req">*</span>
                </label>
                <input
                  id="np-title"
                  type="text"
                  {...NO_AUTOFILL_INPUT_PROPS}
                  placeholder={`${LIMITS.title} 字内`}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setSubmitError("");
                    setErrors((p) => ({
                      ...p,
                      title: fieldLimitError("title", e.target.value),
                    }));
                  }}
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby="np-title-error"
                  className={`project-input ${errors.title ? "project-input-error" : ""}`}
                />
                {/* 错误槽常驻：报错出现/消失时下方字段零位移 */}
                <p className="project-error" id="np-title-error">
                  {errors.title ?? ""}
                </p>
              </div>
              <div className="project-basics-row">
                <div className="project-field">
                  <span className="project-label">
                    日期<span className="project-req">*</span>
                  </span>
                  <DatePicker
                    value={date}
                    ariaLabel="日期"
                    onChange={(v) => {
                      setDate(v);
                      if (errors.date)
                        setErrors((p) => ({ ...p, date: undefined }));
                    }}
                    error={!!errors.date}
                  />
                  <p className="project-error">{errors.date ?? ""}</p>
                </div>
                <div className="project-field">
                  <label className="project-label" htmlFor="np-display-mode">
                    展示模式
                  </label>
                  <SelectMenu<DisplayMode>
                    id="np-display-mode"
                    value={displayMode}
                    options={[
                      { value: "frame", label: "汇报展示" },
                      { value: "bare", label: "网页发布" },
                    ]}
                    onChange={setDisplayMode}
                    disabled={loading}
                  />
                  <p className="project-error" />
                </div>
              </div>
            </section>

            {/* ── 分类与检索 ── */}
            <section className="project-card">
              <CardHead icon={ICON_TAG} title="分类与检索" />
              <div className="project-field">
                <label className="project-label" htmlFor="np-tag">
                  标签
                </label>
                {/* Figma 式取色器：输入框内右侧色点，点击弹出浅色系色板 */}
                <div className="tag-input-wrap relative">
                  <input
                    id="np-tag"
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    placeholder={`${LIMITS.tag} 字内`}
                    value={tag}
                    onChange={(e) => {
                      setTag(e.target.value);
                      setSubmitError("");
                      setErrors((p) => ({
                        ...p,
                        tag: fieldLimitError("tag", e.target.value),
                      }));
                    }}
                    aria-invalid={Boolean(errors.tag)}
                    aria-describedby="np-tag-error"
                    className={`project-input ${errors.tag ? "project-input-error" : ""}`}
                  />
                  <button
                    ref={colorTriggerRef}
                    type="button"
                    aria-label="选择标签颜色"
                    aria-expanded={colorOpen}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      event.currentTarget.focus({ preventScroll: true });
                      setColorOpen((o) => !o);
                    }}
                    style={{ backgroundColor: tagSwatchColor(tagColor) }}
                    className="absolute right-2.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 cursor-pointer rounded-full shadow-[inset_0_0_0_1px_var(--border-hover)] transition-shadow duration-150 hover:ring-2 hover:ring-[var(--border)]"
                  />
                  {colorOpen && (
                    <div
                      ref={colorPanelRef}
                      role="dialog"
                      aria-label="标签色板"
                      style={{ visibility: "hidden" }}
                      className="absolute z-[var(--z-dropdown)] flex w-max flex-wrap overflow-y-auto overscroll-none gap-[var(--option-gap)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[var(--shadow-popover)]"
                    >
                      {TAG_PALETTE.map((c) => (
                        <button
                          key={c.bg}
                          type="button"
                          aria-label={`标签颜色：${c.name}`}
                          aria-pressed={tagColor === c.bg}
                          onClick={() => {
                            setTagColor(c.bg);
                            setColorOpen(false);
                            colorTriggerRef.current?.focus({
                              preventScroll: true,
                            });
                          }}
                          style={{ backgroundColor: c.swatch }}
                          className="flex size-[var(--option-height-compact)] cursor-pointer items-center justify-center rounded-[var(--radius-inline)] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)] transition-transform duration-150 hover:scale-105"
                        >
                          {tagColor === c.bg && (
                            <IconCheck className="h-3.5 w-3.5 text-[var(--text-on-fill)]" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {/* 与左侧名称错误槽同结构同高：超长等错误落在此处，同时保证关键词框与日期框对齐 */}
                <p className="project-error" id="np-tag-error">
                  {errors.tag ?? ""}
                </p>
              </div>
              <div className="project-field">
                <label className="project-label" htmlFor="np-keywords">
                  关键词
                </label>
                <input
                  id="np-keywords"
                  type="text"
                  {...NO_AUTOFILL_INPUT_PROPS}
                  placeholder={`用逗号分隔，${LIMITS.keywords} 字内`}
                  value={keywords}
                  onChange={(e) => {
                    setKeywords(e.target.value);
                    setSubmitError("");
                    setErrors((p) => ({
                      ...p,
                      keywords: fieldLimitError("keywords", e.target.value),
                    }));
                  }}
                  aria-invalid={Boolean(errors.keywords)}
                  aria-describedby="np-keywords-error"
                  className={`project-input ${errors.keywords ? "project-input-error" : ""}`}
                />
                {/* 错误槽常驻：与左侧日期位对应，报错零位移 */}
                <p className="project-error" id="np-keywords-error">
                  {errors.keywords ?? ""}
                </p>
              </div>
            </section>

            {/* ── 汇报简介 ── */}
            <section className="project-card">
              <CardHead icon={ICON_DESC} title="汇报简介" />
              <div className="project-field">
                <label className="project-label" htmlFor="np-desc">
                  汇报简介
                </label>
                <textarea
                  {...NO_AUTOFILL_INPUT_PROPS}
                  id="np-desc"
                  placeholder={`${LIMITS.description} 字内`}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setSubmitError("");
                    setErrors((p) => ({
                      ...p,
                      description: fieldLimitError(
                        "description",
                        e.target.value,
                      ),
                    }));
                  }}
                  aria-invalid={Boolean(errors.description)}
                  aria-describedby="np-description-error"
                  className={`project-input ${errors.description ? "project-input-error" : ""}`}
                />
                {/* 错误槽常驻：与日期、关键词和上传文件的错误槽保持同一位置 */}
                <p className="project-error" id="np-description-error">
                  {errors.description ?? ""}
                </p>
              </div>
            </section>

            {/* ── 汇报文件 ── */}
            <section className="project-card">
              <CardHead icon={ICON_FILE} title="汇报文件" />

              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.html,.htm,.xhtml,application/zip,text/html"
                className="sr-only"
                onChange={(e) => acceptFile(e.target.files?.[0])}
              />

              {!file ? (
                requireFile ? (
                  <div
                    role="button"
                    data-file-error={!!errors.file}
                    aria-describedby="np-file-error"
                    tabIndex={0}
                    onClick={openPicker}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openPicker();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDrag(true);
                    }}
                    onDragLeave={() => setDrag(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDrag(false);
                      acceptFile(e.dataTransfer.files?.[0]);
                    }}
                    className={`upload-zone ${drag ? "upload-zone-drag" : ""}`}
                  >
                    <span className="text-[var(--icon-muted)]">
                      {ICON_FILE}
                    </span>
                    <span className="upload-title">选择 ZIP 或 HTML 文件</span>
                    <span className="upload-hint">
                      ZIP 根目录需包含 report.html
                    </span>
                  </div>
                ) : (
                  <div className="file-state">
                    <div className="file-state-row">
                      <span className="file-badge">FILE</span>
                      <div className="min-w-0">
                        <p className="file-name">当前汇报已上传</p>
                        <p className="file-size">不更换则保留原汇报文件</p>
                      </div>
                    </div>
                    <div className="file-swap">
                      <button
                        type="button"
                        onClick={() => {
                          if (fileInputRef.current)
                            fileInputRef.current.value = "";
                          openPicker();
                        }}
                        className="btn-action"
                        data-file-error={!!errors.file}
                        aria-describedby="np-file-error"
                      >
                        更换文件
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div className="file-state">
                  <div className="file-state-row">
                    <span className="file-badge">
                      {uploadFileKind(file) === "html" ? "HTML" : "ZIP"}
                    </span>
                    <div className="min-w-0">
                      <p className="file-name">{file.name}</p>
                      <p className="file-size">{formatSize(file.size)} MB</p>
                    </div>
                  </div>
                  <div className="file-swap">
                    <FilePreview file={file} />
                    {!requireFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setFile(null);
                          setErrors((p) => ({ ...p, file: undefined }));
                          if (fileInputRef.current)
                            fileInputRef.current.value = "";
                        }}
                        className="btn-action"
                        data-file-error={!!errors.file}
                        aria-describedby="np-file-error"
                      >
                        取消更换
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (fileInputRef.current)
                          fileInputRef.current.value = "";
                        openPicker();
                      }}
                      className="btn-action"
                      data-file-error={!!errors.file}
                      aria-describedby="np-file-error"
                    >
                      更换文件
                    </button>
                  </div>
                </div>
              )}

              {/* 错误槽位常驻：与其余三张卡片的底部错误槽保持同一位置 */}
              <div
                id="np-file-error"
                className="upload-error-slot"
                role="alert"
              >
                {!missingFile || errors.file ? (
                  errors.file
                ) : (
                  <>
                    请重新选择文件{" "}
                    {!requireFile && (
                      <button
                        type="button"
                        className="btn-action type-control-sm"
                        onClick={() => {
                          setMissingFile(false);
                          setErrors((p) => ({ ...p, file: undefined }));
                        }}
                      >
                        保留原文件
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          </fieldset>

          {/* 页面级 Action Row：服务端提交错误落在此处；编辑态有影响关联时固定预留提示槽避免选文件跳动 */}
          {impact && impact.links + impact.boards + impact.open > 0 && (
            <p
              className="mt-4 min-h-[var(--line-height-caption)] type-caption text-[var(--text-secondary)]"
              role="status"
            >
              {file ? (
                <>
                  {[
                    impact.links > 0 && impact.links + " 条分享链接",
                    impact.boards > 0 && impact.boards + " 个面板",
                  ]
                    .filter(Boolean)
                    .join("、")}
                  {impact.links + impact.boards > 0 && "将指向新内容。"}
                  {impact.open > 0 && impact.open + " 条待处理批注需核对位置。"}
                </>
              ) : null}
            </p>
          )}
          <div className="page-actions">
            <p className="page-actions-error" role="alert">
              {submitError}
            </p>
            <Link
              href="/home"
              inert={loading}
              onClick={(event) => {
                if (loading || dirty) {
                  event.preventDefault();
                  if (!loading) setDiscard(true);
                }
              }}
              className="btn-light"
            >
              取消
            </Link>
            <button
              type="submit"
              disabled={loading || !ready}
              className="btn-primary"
            >
              <StableButtonLabel
                active={
                  <>
                    {loading && <span className="spinner" aria-hidden />}
                    {loading ? submittingLabel : submitLabel}
                  </>
                }
                states={[
                  submitLabel,
                  {
                    icon: <span className="spinner" aria-hidden />,
                    text: submittingLabel,
                  },
                ]}
              />
            </button>
          </div>
        </form>
        <Modal
          open={discard}
          title="放弃未保存的修改？"
          onClose={() => setDiscard(false)}
        >
          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setDiscard(false)}
            >
              继续编辑
            </button>
            <button
              type="button"
              className="btn-danger-soft"
              onClick={() => {
                resetDraft();
                router.push("/home");
              }}
            >
              放弃修改
            </button>
          </div>
        </Modal>
      </div>
    </main>
  );
}
