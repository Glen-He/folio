"use client";

import {
  COPY_FEEDBACK_MS,
  writeClipboardText,
} from "@/shared/ui/copy-feedback-button";
import { REPORT_SHARE_REQUEST_EVENT } from "@/features/reports/viewer/report-frame";
import { toast } from "sonner";
import { ReadingFind } from "./reading-find";
import { ReadingPointer, type PointerMode } from "./reading-pointer";
import { ReadingSpotlight } from "./reading-spotlight";
import {
  IconClose,
  IconContents,
  IconLaserPointer,
  IconSpotlight,
  IconPin,
  IconCheck,
  IconUndo,
} from "@/shared/ui/icons";
import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import type {
  ProjectReport,
  ReadingPosition,
  ReviewIframeEvent,
  ReviewParentCommand,
  ReviewSectionOutline,
} from "@/features/reports/viewer/report-review-protocol";

type ReadingEvent = Extract<
  ReviewIframeEvent,
  {
    type:
      | "reading-position"
      | "reading-dismiss"
      | "reading-enter"
      | "open-find"
      | "close-find"
      | "talk-step"
      | "find-result";
  }
>;
export type ReadingHandle = { receive: (event: ReadingEvent) => void };
// 返回要给读者留出核对目标的时间。续读提示只在刚打开时使用。
const shortcutTiming = {
  restart: { idle: 6000, screens: 0.2 },
  back: { idle: 20000, screens: 1.5, minimum: 8000, settle: 3000 },
};

type ReadingShortcut =
  { kind: "restart" } | { kind: "back"; minimumUntil: number; far: boolean };

const pointers = [
  { mode: "laser", label: "激光笔", Icon: IconLaserPointer },
  { mode: "spotlight", label: "聚焦", Icon: IconSpotlight },
] as const;

function savedReadingPosition(key: string): ReadingPosition | null {
  if (location.hash || new URLSearchParams(location.search).has("at"))
    return null;
  try {
    const saved = JSON.parse(
      localStorage.getItem(key) ?? "null",
    ) as ReadingPosition | null;
    if (
      saved &&
      Number.isSafeInteger(saved.y) &&
      saved.y > 0 &&
      saved.y < 1e7 &&
      Number.isSafeInteger(saved.sectionIndex) &&
      saved.sectionIndex >= 0 &&
      saved.sectionIndex < 10000 &&
      Number.isSafeInteger(saved.offset) &&
      Math.abs(saved.offset) < 1e7 &&
      (saved.state === undefined ||
        (typeof saved.state === "string" && saved.state.length <= 2400))
    ) {
      return saved;
    }
  } catch {
    /* 禁用存储或进度损坏时从篇首阅读。 */
  }
  return null;
}

export function ReadingTools({
  ref,
  owner,
  revisionId,
  sections,
  reports,
  view,
  index,
  back,
  skipResume,
  revealReading,
  send,
}: {
  ref: Ref<ReadingHandle>;
  owner: boolean;
  revisionId: string;
  sections: ReviewSectionOutline[];
  reports: ProjectReport[];
  view: "read" | "browse" | "review";
  index: number;
  back: boolean;
  skipResume: boolean;
  revealReading: () => void;
  send: (cmd: ReviewParentCommand) => void;
}) {
  const reviewing = view === "review";
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const storageKey = `surge:reading:${revisionId}`;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"contents" | "project" | "marks">("contents");
  const project = tab === "project";
  const bookmarks = tab === "marks";
  const [awayFromTop, setAwayFromTop] = useState(false);
  const [shortcut, setShortcut] = useState<ReadingShortcut | null>(null);
  const shortcutButton = useRef<HTMLButtonElement>(null);
  const hoveredButton = useRef<HTMLButtonElement | null>(null);
  const previousDepth = useRef(0);
  const [pointer, setPointer] = useState<PointerMode | null>(null);
  const [copied, setCopied] = useState(false);
  const undoInk = useRef<(() => boolean) | null>(null);
  const [canUndoInk, setCanUndoInk] = useState(false);
  const showInkUndo =
    pointer === "laser" || (pointer === "spotlight" && canUndoInk);
  const latest = useRef<ReadingPosition | null>(null);
  const resume = useRef<{ position: ReadingPosition; sent: boolean } | null>(
    null,
  );
  useLayoutEffect(() => {
    const position =
      !skipResume && !latest.current && savedReadingPosition(storageKey);
    if (!position) {
      revealReading();
      return;
    }
    resume.current = { position, sent: false };
    // 沙箱未能初始化或回执丢失时恢复操作，不在读者开始阅读后补跳。
    const timeout = window.setTimeout(() => {
      if (!resume.current) return;
      resume.current = null;
      revealReading();
    }, 5000);
    return () => {
      window.clearTimeout(timeout);
      resume.current = null;
    };
  }, [storageKey, skipResume, revealReading]);
  const [filtersChanged, setFiltersChanged] = useState(false);
  const [finding, setFinding] = useState(false);
  const [count, setCount] = useState("");
  const [marks, setMarks] = useState<ReadingPosition[]>([]);
  const [editingMarks, editMarks] = useState(false);
  const [start, setStart] = useState<ReadingPosition | null>(null);
  const drag = useRef(-1);
  function moveMark(from: number, to: number) {
    if (!marks[from] || !marks[to] || from === to) return;
    const next = marks.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    saveMarks(next);
  }
  const [cursor, setCursor] = useState(-1);
  const marksKey = "surge:talk:" + revisionId;
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(marksKey) ?? "[]");
        if (Array.isArray(saved))
          setMarks(
            saved.filter(
              (m) =>
                (m?.label === undefined || typeof m.label === "string") &&
                Number.isSafeInteger(m?.sectionIndex) &&
                Number.isFinite(m.y) &&
                Number.isFinite(m.offset),
            ),
          );
      } catch {}
    });
    return () => cancelAnimationFrame(id);
  }, [marksKey]);
  function addMark() {
    const pos = latest.current;
    if (!pos) return;
    const index = marks.findIndex(
      (m) =>
        m.sectionIndex === pos.sectionIndex &&
        m.y === pos.y &&
        m.state === pos.state,
    );
    if (index >= 0) {
      setCursor(index);
      return;
    }
    saveMarks([...marks, pos]);
    setCursor(marks.length);
  }
  function saveMarks(next: ReadingPosition[]) {
    setMarks(next);
    setCursor(-1);
    try {
      localStorage.setItem(marksKey, JSON.stringify(next));
    } catch {
      toast.info("仅本次阅读可用");
    }
  }
  function jumpToMark(i: number) {
    const position = marks[i];
    if (!position) return;
    setPointer(null);
    if (!start) setStart(latest.current);
    setCursor(i);
    setOpen(false);
    send({ type: "resume-position", position });
  }
  function openFind() {
    setOpen(false);
    setPointer(null);
    if (!finding) {
      setFiltersChanged(false);
      setCount("");
    }
    setFinding(true);
    root.current
      ?.querySelector<HTMLInputElement>(".reading-find input")
      ?.select();
  }
  useLayoutEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]') || e.isComposing) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        openFind();
        return;
      }
      if (
        pointer &&
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "z" &&
        !(
          e.target instanceof Element &&
          e.target.closest("input,textarea,[contenteditable]")
        )
      ) {
        // 直接读取画布中的笔迹，避免快捷键早于按钮状态更新。
        if (!e.repeat && undoInk.current?.()) e.preventDefault();
        return;
      }
      if (
        finding &&
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector('[role="menu"], [role="listbox"]')
      ) {
        e.preventDefault();
        setFinding(false);
        trigger.current?.focus();
        return;
      }
      if (
        reviewing ||
        !owner ||
        !marks.length ||
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        !["ArrowUp", "ArrowDown"].includes(e.key)
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest("input,textarea,[contenteditable]")
      )
        return;
      e.preventDefault();
      jumpToMark(
        e.key === "ArrowDown"
          ? (cursor + 1) % marks.length
          : cursor <= 0
            ? marks.length - 1
            : cursor - 1,
      );
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const current = reports.findIndex((it) => it.current);
  const hasProject = reports.length > 1 && current >= 0;
  const previous = reports[current + 1];
  const next = reports[current - 1];
  useImperativeHandle(ref, () => ({
    receive(event) {
      if (event.type === "reading-enter") {
        hoveredButton.current = null;
        return;
      }
      if (event.type === "reading-dismiss") {
        setOpen(false);
        return;
      }
      if (event.type === "talk-step") {
        if (owner && !reviewing && marks.length)
          jumpToMark(
            event.step === 1
              ? (cursor + 1) % marks.length
              : cursor <= 0
                ? marks.length - 1
                : cursor - 1,
          );
        return;
      }
      if (event.type === "open-find") {
        openFind();
        return;
      }
      if (event.type === "close-find") {
        setFinding(false);
        return;
      }
      if (event.type === "find-result") {
        setFiltersChanged(event.filtersChanged);
        setCount(
          event.total && event.current
            ? event.current + " / " + event.total
            : "未找到",
        );
        if (!finding && !event.current) toast.info("未能定位原文");
        return;
      }
      const pos = event.position;
      const pending = resume.current;
      if (pending) {
        // 原生历史恢复优先。主动恢复期间不把篇首或中间帧当作新进度。
        if (!pending.sent && pos.y === 0 && !event.jumped) {
          pending.sent = true;
          send({
            type: "resume-position",
            position: pending.position,
            automatic: true,
          });
          return;
        }
        if (pending.sent && !event.restored && !event.jumped) return;
        resume.current = null;
        if (pos.y > 0) setShortcut({ kind: "restart" });
        revealReading();
      }
      if (!latest.current && !skipResume) {
        const url = new URL(location.href);
        const at = url.searchParams.get("at");
        const find = new URLSearchParams(url.hash.slice(1)).get("find");
        if (at) {
          const [rev, section, offset, y, ...extra] = at.split(":");
          const dest = {
            sectionIndex: Number(section),
            offset: Number(offset),
            y: Number(y),
            state: extra.join(":").slice(0, 2400),
          };
          if (
            rev === revisionId &&
            Number.isSafeInteger(dest.sectionIndex) &&
            dest.sectionIndex >= 0 &&
            dest.sectionIndex < 10000 &&
            Number.isSafeInteger(dest.offset) &&
            Math.abs(dest.offset) < 1e7 &&
            Number.isSafeInteger(dest.y) &&
            dest.y >= 0 &&
            dest.y < 1e7
          ) {
            send({ type: "resume-position", position: dest });
          } else toast.info("原位置已失效");
        } else if (find && find.length <= 120)
          send({
            type: "find-text",
            text: find,
            hit: Number(new URLSearchParams(url.hash.slice(1)).get("hit")),
          });
      }
      try {
        const previous = latest.current;
        if (
          previous &&
          (previous.y !== pos.y || previous.state !== pos.state)
        ) {
          if (pos.y === 0) localStorage.removeItem(storageKey);
          else localStorage.setItem(storageKey, JSON.stringify(pos));
        }
      } catch {
        /* 禁用本地存储时仍可阅读。 */
      }
      setAwayFromTop(pos.y > 0);
      if (event.jumped || event.depth !== previousDepth.current) {
        setShortcut(
          event.depth && !reviewing
            ? {
                kind: "back",
                minimumUntil: performance.now() + shortcutTiming.back.minimum,
                far: false,
              }
            : null,
        );
      } else if (!event.depth && !pos.y && latest.current?.y) {
        setShortcut(null);
      } else if (event.scrollScreens !== null && latest.current?.y !== pos.y) {
        const distance = event.scrollScreens;
        setShortcut((current) => {
          if (!current) return null;
          if (current.kind === "restart")
            return distance >= shortcutTiming.restart.screens ? null : current;
          return { ...current, far: distance >= shortcutTiming.back.screens };
        });
      }
      previousDepth.current = event.depth;
      latest.current = pos;
    },
  }));
  // 快捷入口与返回栈分离。使用鼠标或键盘操作时保留当前目标。
  useEffect(() => {
    if (!shortcut || finding) return;
    let timer: number;
    function expire() {
      const button = shortcutButton.current;
      if (
        button &&
        (button === hoveredButton.current || button.matches(":focus-visible"))
      ) {
        timer = window.setTimeout(expire, 500);
      } else {
        setShortcut(null);
      }
    }
    const delay =
      shortcut.kind === "back" && shortcut.far
        ? Math.max(
            shortcut.minimumUntil - performance.now(),
            shortcutTiming.back.settle,
          )
        : shortcutTiming[shortcut.kind].idle;
    timer = window.setTimeout(expire, delay);
    return () => window.clearTimeout(timer);
  }, [shortcut, finding]);
  useEffect(() => {
    if (!open && !pointer) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (editingMarks && open && bookmarks) {
        editMarks(false);
        return;
      }
      setOpen(false);
      if (!open) setPointer(null);
      trigger.current?.focus();
    };
    const tools = root.current;
    const list = tools?.querySelector<HTMLElement>(".reading-list");
    const release = tools && list ? bindScrollBoundary(tools, list) : undefined;
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape, true);
    root.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
    return () => {
      release?.();
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open, pointer, project, reviewing, bookmarks, editingMarks]);
  const [lastView, setLastView] = useState(view);
  if (lastView !== view) {
    setLastView(view);
    setShortcut(null);
    setOpen(false);
    setPointer(null);
    setFinding(false);
    setTab("contents");
  }
  const exit = useCallback(() => setPointer(null), []);
  async function sharePosition() {
    const pos = latest.current;
    if (!pos) return;
    const at = [
      revisionId,
      pos.sectionIndex,
      pos.offset,
      pos.y,
      pos.state ?? "",
    ].join(":");
    if (owner && location.pathname.startsWith("/view/")) {
      setOpen(false);
      window.dispatchEvent(
        new CustomEvent(REPORT_SHARE_REQUEST_EVENT, { detail: at }),
      );
      return;
    }
    const url = new URL(location.href);
    url.hash = "";
    const item = url.searchParams.get("item");
    url.search = "";
    if (item) url.searchParams.set("item", item);
    url.searchParams.set("at", at);
    try {
      await writeClipboardText(url.href);
      setCopied(true);
    } catch {
      toast.error("复制失败，请重试");
    }
  }
  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    return () => window.clearTimeout(timeout);
  }, [copied]);
  function activate(mode: PointerMode) {
    setOpen(false);
    setTab("contents");
    setFinding(false);
    setPointer((active) => (active === mode ? null : mode));
  }
  function navigateReading(action: "restart" | "back") {
    setOpen(false);
    setPointer(null);
    setShortcut(null);
    trigger.current?.focus({ preventScroll: true });
    if (action === "back") {
      send({ type: "return-position" });
      return;
    }
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* 存储不可用时仍可回到开头。 */
    }
    send({
      type: "resume-position",
      position: { sectionIndex: 0, offset: 0, y: 0 },
    });
  }
  const pad = (num: number) => String(num).padStart(2, "0");
  return (
    <div className="reading-tools type-caption" ref={root} data-view={view}>
      {finding && (
        <ReadingFind
          send={send}
          count={count}
          restore={
            filtersChanged && back
              ? () => {
                  setFinding(false);
                  navigateReading("back");
                }
              : undefined
          }
          close={() => setFinding(false)}
        />
      )}
      {!reviewing && (
        <>
          {shortcut && !open && !pointer && !finding && (
            <button
              ref={shortcutButton}
              onPointerEnter={(event) => {
                hoveredButton.current = event.currentTarget;
                send({ type: "watch-reading-entry" });
              }}
              onPointerLeave={() => {
                hoveredButton.current = null;
              }}
              type="button"
              className="reading-pill"
              aria-label={
                shortcut.kind === "back" ? "返回刚才的位置" : undefined
              }
              data-hint={
                shortcut.kind === "back" ? "返回刚才的位置" : undefined
              }
              onClick={() => navigateReading(shortcut.kind)}
            >
              {shortcut.kind === "back" ? (
                <IconUndo className="size-4" />
              ) : (
                "从头阅读"
              )}
            </button>
          )}
          {pointer && (
            <ReadingPointer
              mode={pointer}
              exit={exit}
              undoRef={undoInk}
              onUndoChange={setCanUndoInk}
            />
          )}
          {pointer === "spotlight" && <ReadingSpotlight exit={exit} />}
          <div className="reading-dock" role="group" aria-label="阅读与讲解">
            {showInkUndo && (
              <button
                type="button"
                aria-label="撤销上一笔"
                aria-keyshortcuts="Meta+Z Control+Z"
                data-hint="撤销上一笔"
                disabled={!canUndoInk}
                className="review-tool-icon-btn"
                onClick={() => undoInk.current?.()}
              >
                <IconUndo className="size-4" />
              </button>
            )}
            {pointers.map(({ mode, label, Icon }) => (
              <button
                key={mode}
                type="button"
                aria-label={label}
                data-hint={label}
                aria-pressed={pointer === mode}
                className="review-tool-icon-btn"
                onClick={() => activate(mode)}
              >
                <Icon className="size-4" />
              </button>
            ))}
            <button
              type="button"
              className="review-tool-icon-btn"
              data-hint={open ? undefined : "目录"}
              ref={trigger}
              aria-expanded={open}
              aria-label="阅读目录"
              onClick={() => {
                setFinding(false);
                if (!open) setTab("contents");
                setOpen(!open);
              }}
            >
              <IconContents className="size-4" />
            </button>
          </div>
          {open && (
            <div className="reading-pop" role="region" aria-label="阅读导航">
              <div className="reading-actions">
                <button
                  aria-pressed={tab === "contents"}
                  onClick={() => setTab("contents")}
                >
                  目录
                </button>
                {hasProject && (
                  <button
                    aria-pressed={project}
                    onClick={() => setTab("project")}
                  >
                    同标签
                  </button>
                )}
                {owner && (
                  <button
                    aria-pressed={bookmarks}
                    onClick={() => setTab("marks")}
                  >
                    标记
                  </button>
                )}

                <button
                  className="reading-location"
                  aria-label={copied ? "已复制" : "分享当前位置"}
                  onClick={sharePosition}
                >
                  {copied ? <IconCheck /> : <IconPin />}
                  {copied ? "已复制" : "分享位置"}
                </button>
              </div>
              <div className="reading-list option-list" data-density="compact">
                {bookmarks && owner
                  ? marks.map((mark, i) => (
                      <div
                        key={i}
                        className="reading-mark"
                        draggable={editingMarks}
                        onDragStart={(e) => {
                          drag.current = i;
                          e.dataTransfer.setData("text/plain", String(i));
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          moveMark(drag.current, i);
                          drag.current = -1;
                        }}
                        onDragEnd={() => {
                          drag.current = -1;
                        }}
                      >
                        {editingMarks ? (
                          <div className="flex gap-1 items-center">
                            <button
                              className="mark-move"
                              disabled={!i}
                              aria-label={"上移标记 " + (i + 1)}
                              onClick={() => moveMark(i, i - 1)}
                            >
                              ↑
                            </button>
                            <button
                              className="mark-move"
                              disabled={i === marks.length - 1}
                              aria-label={"下移标记 " + (i + 1)}
                              onClick={() => moveMark(i, i + 1)}
                            >
                              ↓
                            </button>
                            <input
                              className="input min-w-0 flex-1"
                              {...NO_AUTOFILL_INPUT_PROPS}
                              aria-label={"标记名称 " + (i + 1)}
                              maxLength={40}
                              placeholder={
                                sections[mark.sectionIndex]?.sectionTitle
                              }
                              value={mark.label ?? ""}
                              onChange={(e) =>
                                saveMarks(
                                  marks.map((m, k) =>
                                    k === i
                                      ? { ...m, label: e.target.value }
                                      : m,
                                  ),
                                )
                              }
                            />
                          </div>
                        ) : (
                          <button
                            aria-current={cursor === i}
                            onClick={() => jumpToMark(i)}
                          >
                            <span>{pad(i + 1)}</span>
                            {mark.label?.trim() ||
                              sections[mark.sectionIndex]?.sectionTitle ||
                              "讲解标记"}
                          </button>
                        )}
                        <button
                          aria-label={"移除讲解标记 " + (i + 1)}
                          onClick={() =>
                            saveMarks(marks.filter((_, j) => j !== i))
                          }
                        >
                          <IconClose className="size-4" />
                        </button>
                      </div>
                    ))
                  : project
                    ? reports.map((entry) => (
                        <a
                          key={entry.href}
                          href={entry.href}
                          aria-current={entry.current}
                        >
                          <span>{entry.date}</span>
                          {entry.title}
                        </a>
                      ))
                    : sections.map((entry, i) => (
                        <button
                          key={i}
                          aria-current={index === i}
                          onClick={() => {
                            setPointer(null);
                            send({
                              type: "scroll-section",
                              sectionIndex: i,
                              sectionTitle: entry.sectionTitle,
                            });
                            setOpen(false);
                            trigger.current?.focus();
                          }}
                        >
                          <span>{pad(i + 1)}</span>
                          {entry.sectionTitle}
                        </button>
                      ))}
                {!bookmarks && !project && !sections.length && (
                  <span>本篇没有章节标题</span>
                )}
              </div>
              {!bookmarks && !project && (
                <div className="reading-actions">
                  {back && (
                    <button onClick={() => navigateReading("back")}>
                      <IconUndo className="size-4" />
                      返回刚才的位置
                    </button>
                  )}
                  {awayFromTop && (
                    <button onClick={() => navigateReading("restart")}>
                      从头阅读
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setPointer(null);
                      send({ type: "reset-section", sectionIndex: index });
                      setOpen(false);
                    }}
                  >
                    恢复本节
                  </button>
                </div>
              )}
              {(project || (bookmarks && owner)) && (
                <div className="reading-actions">
                  {bookmarks ? (
                    <>
                      {!editingMarks && (
                        <button onClick={addMark}>标记当前位置</button>
                      )}
                      {(marks.length > 0 || editingMarks) && (
                        <button onClick={() => editMarks(!editingMarks)}>
                          {editingMarks ? "完成" : "整理"}
                        </button>
                      )}
                      {start && !editingMarks && (
                        <button
                          onClick={() => {
                            send({ type: "resume-position", position: start });
                            setStart(null);
                            setPointer(null);
                            setCursor(-1);
                            setOpen(false);
                          }}
                        >
                          回到起点
                        </button>
                      )}
                      {marks.length > 0 && (
                        <>
                          <button
                            data-hint="⌥ ↑"
                            aria-keyshortcuts="Alt+ArrowUp"
                            onClick={() =>
                              jumpToMark(
                                cursor <= 0 ? marks.length - 1 : cursor - 1,
                              )
                            }
                          >
                            上一个
                          </button>
                          <button
                            data-hint="⌥ ↓"
                            aria-keyshortcuts="Alt+ArrowDown"
                            onClick={() =>
                              jumpToMark((cursor + 1) % marks.length)
                            }
                          >
                            下一个
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {previous && <a href={previous.href}>上一篇</a>}
                      {next && <a href={next.href}>下一篇</a>}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
