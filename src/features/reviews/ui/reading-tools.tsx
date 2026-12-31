"use client";

import {
  COPY_FEEDBACK_MS,
  writeClipboardText,
} from "@/shared/ui/copy-feedback-button";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { REPORT_SHARE_REQUEST_EVENT } from "@/features/reports/viewer/report-frame";
import { toast } from "sonner";
import { showReviewUndo } from "./review-undo";
import { ReadingFind } from "./reading-find";
import {
  PRESENT_PEN_COLORS,
  ReadingPointer,
  type PresentTool,
} from "./reading-pointer";
import { ReadingSpotlight, type SpotlightMode } from "./reading-spotlight";
import { PresenterDock } from "./presenter-dock";
import {
  IconArrowDown,
  IconArrowUp,
  IconArrowUpToLine,
  IconClose,
  IconContents,
  IconMessageSquare,
  IconPresentation,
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
  PresentationRect,
  ProjectReport,
  ReadingPosition,
  ReviewIframeEvent,
  ReviewParentCommand,
  ReviewSectionOutline,
} from "@/features/reports/viewer/report-review-protocol";

const checkLabels: Record<string, string> = {
  resource: "资源缺失",
  image: "图片加载失败",
  script: "页面脚本异常",
  link: "章节跳转失效",
  source: "来源缺失",
  chart: "图表加载失败",
  webgl: "三维预览不可用",
  timeout: "检查未完成，请重试",
};

type ReadingEvent = Extract<
  ReviewIframeEvent,
  {
    type:
      | "reading-position"
      | "reading-dismiss"
      | "reading-enter"
      | "open-find"
      | "close-find"
      | "chapter-key"
      | "find-page"
      | "talk-step"
      | "source-missing"
      | "preflight-result"
      | "find-result"
      | "present-pointer"
      | "present-scroll"
      | "focus-target"
      | "presentation-cards"
      | "present-key";
  }
>;
export type ReadingHandle = { receive: (event: ReadingEvent) => void };
// 返回要给读者留出核对目标的时间。
const backTiming = {
  idle: 20000,
  screens: 1.5,
  minimum: 8000,
  settle: 3000,
};

type BackShortcut = { minimumUntil: number; far: boolean };

function backToTopThreshold(): number {
  return Math.max(320, Math.round(window.innerHeight * 0.45));
}

function frameOffset(): { left: number; top: number } {
  const rect = document
    .querySelector(".report-frame")
    ?.getBoundingClientRect();
  return rect ? { left: rect.left, top: rect.top } : { left: 0, top: 0 };
}

export function readingStorageKey(revisionId: string, owner: boolean): string {
  return `workspace:v1:reading:${owner ? "" : "guest:"}${revisionId}`;
}

export function savedReadingPosition(key: string): ReadingPosition | null {
  if (location.hash || new URLSearchParams(location.search).has("at"))
    return null;
  try {
    const saved = JSON.parse(
      localStorage.getItem(key) ?? "null",
    ) as ReadingPosition | null;
    if (
      saved &&
      Number.isSafeInteger(saved.y) &&
      (saved.y > 0 ||
        (saved.y === 0 &&
          Array.isArray(saved.searches) &&
          saved.searches.some(Boolean))) &&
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
  reviewOpen = false,
  onToggleReview,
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
  reviewOpen?: boolean;
  onToggleReview?: () => void;
  revealReading: () => void;
  send: (cmd: ReviewParentCommand) => void;
}) {
  const reviewing = view === "review";
  // 直达只供临时核对，包含后续自动滚动和试探性浏览。
  const temporary = useRef(skipResume);
  const [checking, setChecking] = useState(false);
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!passed) return;
    const timer = window.setTimeout(() => setPassed(false), 2000);
    return () => window.clearTimeout(timer);
  }, [passed]);
  const [issues, setIssues] = useState<string[]>([]);
  useEffect(() => {
    if (!checking) return;
    const timer = window.setTimeout(() => {
      setChecking(false);
      setIssues(["timeout"]);
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [checking]);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const storageKey = readingStorageKey(revisionId, owner);
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"contents" | "project" | "marks">("contents");
  const project = tab === "project";
  const bookmarks = tab === "marks";
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [backShortcut, setBackShortcut] = useState<BackShortcut | null>(null);
  const shortcutButton = useRef<HTMLButtonElement>(null);
  const hoveredButton = useRef<HTMLButtonElement | null>(null);
  const previousDepth = useRef(0);
  const returning = useRef(false);
  // 正交演讲与指示状态：演示模式、指针工具（操作/激光/画笔）与视觉聚焦互不互斥。
  const [presenting, setPresenting] = useState(false);
  const [tool, setTool] = useState<PresentTool>("browse");
  const [penColor, setPenColor] = useState<string>(PRESENT_PEN_COLORS[0].value);
  const [quickLaser, setQuickLaser] = useState(false);
  const [spotlightActive, setSpotlightActive] = useState(false);
  const [spotlightMode, setSpotlightMode] = useState<SpotlightMode>("area");
  const [spotlightPicking, setSpotlightPicking] = useState(false);
  const [followRadius, setFollowRadius] = useState(165);
  const [followPoint, setFollowPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [scrollPos, setScrollPos] = useState({ x: 0, y: 0 });
  const [probe, setProbe] = useState<{
    rect: PresentationRect | null;
    scroll: { x: number; y: number };
  }>({ rect: null, scroll: { x: 0, y: 0 } });
  const [cards, setCards] = useState({ current: 0, total: 0 });
  const [blackout, setBlackout] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const [copied, setCopied] = useState(false);
  const undoInk = useRef<(() => boolean) | null>(null);
  const clearInk = useRef<(() => void) | null>(null);
  const [canUndoInk, setCanUndoInk] = useState(false);
  const hasOverlay =
    presenting &&
    (tool !== "browse" || spotlightActive || canUndoInk || quickLaser);

  // 仅在启用演示、聚焦或笔迹时通知 iframe 同步坐标/滚动与隐藏顶栏，日常零开销。
  const needPointerEcho =
    presenting ||
    (spotlightActive && spotlightMode === "follow") ||
    quickLaser;
  const needScrollSync =
    presenting || spotlightActive || tool !== "browse" || canUndoInk;
  useEffect(() => {
    sendRef.current({
      type: "set-presentation",
      active: presenting,
      trackPointer: needPointerEcho,
      trackScroll: needScrollSync,
    });
  }, [presenting, needPointerEcho, needScrollSync]);

  useEffect(() => {
    if (!needPointerEcho) return;
    const onMove = (e: PointerEvent) => {
      setFollowPoint({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [needPointerEcho]);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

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
      sendRef.current({ type: "reveal-document" });
      revealReading();
    }, 4000);
    return () => {
      window.clearTimeout(timeout);
      resume.current = null;
    };
  }, [storageKey, skipResume, revealReading]);
  const [filtersChanged, setFiltersChanged] = useState(false);
  const [finding, setFinding] = useState(false);
  const [count, setCount] = useState("");
  type Mark = ReadingPosition & { markId: string };
  const [marks, setMarks] = useState<Mark[]>([]);
  const savedMarks = useRef<Mark[]>([]);
  const [results, setResults] = useState<{
    rows: string[];
    page: number;
    total: number;
  }>({ rows: [], page: 0, total: 0 });
  const [digits, setDigits] = useState("");
  const [detour, setDetour] = useState(false);
  const enteringMark = useRef(false);
  useEffect(() => {
    if (!digits) return;
    const timer = setTimeout(() => setDigits(""), 2200);
    return () => clearTimeout(timer);
  }, [digits]);
  function chapter(key: string) {
    if (
      view !== "read" ||
      open ||
      presenting ||
      tool !== "browse" ||
      spotlightActive ||
      finding ||
      !sections.length
    )
      return false;
    if (/^[0-9]$/.test(key)) {
      setDigits((prev) => (prev + key).slice(-4));
      return true;
    }
    if (!digits) return false;
    if (key === "Enter") {
      const idx = Number(digits) - 1;
      if (sections[idx])
        send({
          type: "scroll-section",
          sectionIndex: idx,
          sectionTitle: sections[idx].sectionTitle,
        });
      setDigits("");
    } else if (key === "Backspace") setDigits(digits.slice(0, -1));
    else if (key === "Escape") setDigits("");
    else return false;
    return true;
  }
  const [editingMarks, editMarks] = useState(false);
  const [start, setStart] = useState<ReadingPosition | null>(null);
  const drag = useRef(-1);
  function moveMark(from: number, to: number) {
    if (!marks[from] || !marks[to] || from === to) return;
    const next = marks.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    saveMarks(next);
  }
  const [activeMark, selectMark] = useState<string>();
  const cursor = marks.findIndex((m) => m.markId === activeMark);
  function setCursor(i: number) {
    selectMark(marks[i]?.markId);
  }
  const marksKey = "workspace:v1:talk:" + revisionId;
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(marksKey) ?? "[]");
        if (Array.isArray(saved))
          setMarks(
            (savedMarks.current = saved
              .filter(
                (m) =>
                  (m?.label === undefined || typeof m.label === "string") &&
                  Number.isSafeInteger(m?.sectionIndex) &&
                  Number.isFinite(m.y) &&
                  Number.isFinite(m.offset),
              )
              .map((m) => ({ ...m, markId: m.markId || crypto.randomUUID() }))),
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
        m.state === pos.state &&
        JSON.stringify(m.searches) === JSON.stringify(pos.searches),
    );
    if (index >= 0) {
      setCursor(index);
      return;
    }
    const mark = { ...pos, markId: crypto.randomUUID() };
    saveMarks([...marks, mark]);
    selectMark(mark.markId);
  }
  function saveMarks(next: Mark[]) {
    savedMarks.current = next;
    setMarks(next);
    try {
      localStorage.setItem(marksKey, JSON.stringify(next));
    } catch {
      toast.info("浏览器存储不可用，本次标记仅在当前页面有效");
    }
  }
  function jumpToMark(i: number) {
    const position = marks[i];
    if (!position) return;
    if (!presenting) {
      setTool("browse");
      setSpotlightActive(false);
      setSpotlightPicking(false);
    }
    if (!start) setStart(latest.current);
    enteringMark.current = true;
    setDetour(false);
    setCursor(i);
    setOpen(false);
    send({ type: "resume-position", position });
  }
  function enterPresentation() {
    setOpen(false);
    setFinding(false);
    setBlackout(false);
    setPresenting(true);
  }
  function exitPresentation() {
    setPresenting(false);
    setBlackout(false);
    setQuickLaser(false);
    setTool("browse");
    setSpotlightActive(false);
    setSpotlightPicking(false);
    clearInk.current?.();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }
  function toggleSpotlight() {
    setOpen(false);
    setFinding(false);
    if (spotlightActive) {
      setSpotlightActive(false);
      setSpotlightPicking(false);
      setProbe({ rect: null, scroll: scrollPos });
    } else {
      setSpotlightActive(true);
      setSpotlightPicking(spotlightMode === "area");
    }
  }
  function switchSpotlightMode(nextMode: SpotlightMode) {
    setSpotlightMode(nextMode);
    setSpotlightActive(true);
    setSpotlightPicking(nextMode === "area");
  }
  function stepPresentation(delta: -1 | 1) {
    if (owner && marks.length > 0) {
      const base = cursor < 0 ? (delta > 0 ? -1 : marks.length) : cursor;
      const next = Math.max(0, Math.min(marks.length - 1, base + delta));
      if (next !== cursor) jumpToMark(next);
      return;
    }
    send({ type: "step-card", delta });
  }
  function adjustFollowRadius(delta: number) {
    setFollowRadius((r) => Math.max(90, Math.min(320, r + delta)));
  }
  const handleWheelForward = useCallback(
    (dx: number, dy: number, shiftKey: boolean) => {
      if (spotlightActive && spotlightMode === "follow" && shiftKey) {
        adjustFollowRadius(dy < 0 ? 20 : -20);
        return;
      }
      sendRef.current({ type: "scroll-by", dx, dy });
    },
    [spotlightActive, spotlightMode],
  );
  function handlePresentKeyEvent(e: {
    key: string;
    shiftKey: boolean;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    kind: "down" | "up";
  }): boolean {
    if (e.kind === "up") {
      if (e.key === "Alt") setQuickLaser(false);
      return false;
    }
    if (e.key === "Alt" && presenting && tool === "browse" && !open && !blackout) {
      setQuickLaser(true);
      return false;
    }
    if (
      (e.metaKey || e.ctrlKey) &&
      !e.shiftKey &&
      !e.altKey &&
      e.key.toLowerCase() === "z" &&
      (presenting || hasOverlay)
    ) {
      return Boolean(undoInk.current?.());
    }
    if (e.key === "Escape") {
      if (blackout) {
        setBlackout(false);
        return true;
      }
      if (open) {
        if (editingMarks && bookmarks) editMarks(false);
        else setOpen(false);
        return true;
      }
      if (spotlightActive && spotlightPicking) {
        setSpotlightActive(false);
        setSpotlightPicking(false);
        return true;
      }
      if (tool !== "browse" || spotlightActive || canUndoInk) {
        setTool("browse");
        setSpotlightActive(false);
        setSpotlightPicking(false);
        setQuickLaser(false);
        clearInk.current?.();
        return true;
      }
      if (presenting) {
        exitPresentation();
        return true;
      }
      return false;
    }
    if (!presenting || e.metaKey || e.ctrlKey || e.altKey) return false;
    const lower = e.key.toLowerCase();
    if (lower === "v") {
      setTool("browse");
      return true;
    }
    if (lower === "l") {
      setTool((cur) => (cur === "laser" ? "browse" : "laser"));
      return true;
    }
    if (lower === "p") {
      setTool((cur) => (cur === "pen" ? "browse" : "pen"));
      return true;
    }
    if (lower === "s") {
      if (e.shiftKey) {
        switchSpotlightMode(spotlightMode === "area" ? "follow" : "area");
      } else {
        toggleSpotlight();
      }
      return true;
    }
    if (lower === "e") {
      clearInk.current?.();
      return true;
    }
    if (lower === "b") {
      setBlackout((b) => !b);
      return true;
    }
    if (lower === "f") {
      toggleFullscreen();
      return true;
    }
    if (e.key === "[") {
      adjustFollowRadius(-25);
      return true;
    }
    if (e.key === "]") {
      adjustFollowRadius(25);
      return true;
    }
    if (e.key === "ArrowLeft" || e.key === "PageUp") {
      stepPresentation(-1);
      return true;
    }
    if (e.key === "ArrowRight" || e.key === "PageDown") {
      stepPresentation(1);
      return true;
    }
    return false;
  }
  function openFind() {
    setOpen(false);
    setTool("browse");
    setSpotlightActive(false);
    setSpotlightPicking(false);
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
      if (
        document.querySelector(
          '[role="dialog"],[role="listbox"],[role="menu"]',
        ) ||
        e.isComposing ||
        e.defaultPrevented
      )
        return;
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !(
          e.target instanceof Element &&
          e.target.closest("input,textarea,button,a,[contenteditable]")
        ) &&
        chapter(e.key)
      ) {
        e.preventDefault();
        return;
      }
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
        !(
          e.target instanceof Element &&
          e.target.closest("input,textarea,[contenteditable]")
        ) &&
        !e.repeat &&
        handlePresentKeyEvent({
          key: e.key,
          shiftKey: e.shiftKey,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          kind: "down",
        })
      ) {
        e.preventDefault();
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
      jumpToMark(cursor + (e.key === "ArrowDown" ? 1 : -1));
    };
    const keyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt") setQuickLaser(false);
    };
    const blur = () => setQuickLaser(false);
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
    };
  });
  const current = reports.findIndex((it) => it.current);
  const hasProject = reports.length > 1 && current >= 0;
  const previous = reports[current + 1];
  const next = reports[current - 1];
  useImperativeHandle(ref, () => ({
    receive(event) {
      if (event.type === "present-pointer") {
        const off = frameOffset();
        setFollowPoint({ x: event.x + off.left, y: event.y + off.top });
        if (presenting && tool === "browse") {
          setQuickLaser(event.altKey);
        }
        return;
      }
      if (event.type === "present-scroll") {
        setScrollPos({ x: event.x, y: event.y });
        return;
      }
      if (event.type === "focus-target") {
        const off = frameOffset();
        setProbe({
          rect: event.rect
            ? {
                left: event.rect.left + off.left,
                top: event.rect.top + off.top,
                right: event.rect.right + off.left,
                bottom: event.rect.bottom + off.top,
              }
            : null,
          scroll: { x: event.scrollX, y: event.scrollY },
        });
        return;
      }
      if (event.type === "presentation-cards") {
        setCards({ current: event.current, total: event.total });
        return;
      }
      if (event.type === "present-key") {
        handlePresentKeyEvent(event);
        return;
      }
      if (event.type === "reading-enter") {
        hoveredButton.current = null;
        return;
      }
      if (event.type === "reading-dismiss") {
        setOpen(false);
        return;
      }
      if (event.type === "find-page") {
        setResults((prev) => ({ ...prev, page: event.page, rows: event.rows }));
        return;
      }
      if (event.type === "chapter-key") {
        chapter(event.key);
        return;
      }
      if (event.type === "talk-step") {
        if (owner && !reviewing && !finding) jumpToMark(cursor + event.step);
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
      if (event.type === "source-missing") {
        toast.info("未找到该来源，请重新搜索");
        return;
      }
      if (event.type === "preflight-result") {
        setChecking(false);
        setIssues(event.issues);
        setPassed(event.issues.length === 0);
        return;
      }
      if (event.type === "find-result") {
        setResults({ rows: event.rows, page: 0, total: event.total });
        setFiltersChanged(event.filtersChanged);
        setCount(
          event.total && event.current
            ? event.current + " / " + event.total
            : event.total
              ? event.total + " 项"
              : "未找到",
        );
        if (!finding && !event.current) toast.info("未能定位原文");
        return;
      }
      const pos = event.position;
      if (enteringMark.current) {
        if (!event.jumped) enteringMark.current = false;
      } else if (
        start &&
        cursor >= 0 &&
        (event.jumped ||
          pos.sectionIndex !== marks[cursor].sectionIndex ||
          Math.abs(pos.y - marks[cursor].y) > window.innerHeight * 0.7)
      )
        setDetour(true);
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
        if (!event.restored) send({ type: "reveal-document" });
        revealReading();
      }
      if (!latest.current && !skipResume) {
        const url = new URL(location.href);
        const at = url.searchParams.get("at");
        const params = new URLSearchParams(url.hash.slice(1));
        const find = params.get("find"),
          source = params.get("source");
        const entry = params.get("entry");
        temporary.current = !!(at || find || source || entry);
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
            send({
              type: "resume-position",
              position: dest,
              recordReturn: false,
            });
          } else toast.info("原位置已失效");
        } else if (entry && entry.length <= 160)
          send({ type: "open-entry", id: entry });
        else if (source && source.length <= 160)
          send({ type: "open-source", id: source });
        else if (find && find.length <= 120)
          send({
            type: "find-text",
            text: find,
            hit: Number(new URLSearchParams(url.hash.slice(1)).get("hit")),
          });
      }
      try {
        const previous = latest.current;
        if (
          !temporary.current &&
          view === "read" &&
          !finding &&
          previous &&
          (previous.y !== pos.y ||
            previous.state !== pos.state ||
            JSON.stringify(previous.searches) !== JSON.stringify(pos.searches))
        ) {
          if (pos.y === 0 && !pos.searches?.some(Boolean))
            localStorage.removeItem(storageKey);
          else localStorage.setItem(storageKey, JSON.stringify(pos));
        }
      } catch {
        /* 禁用本地存储时仍可阅读。 */
      }
      setShowBackToTop(pos.y >= backToTopThreshold());
      const popped = event.depth < previousDepth.current;
      const wasReturning = returning.current;
      if (popped) returning.current = false;
      if (event.jumped) {
        returning.current = false;
        setBackShortcut(
          event.depth && !reviewing
            ? {
                minimumUntil: performance.now() + backTiming.minimum,
                far: false,
              }
            : null,
        );
      } else if (popped) {
        setBackShortcut(
          wasReturning && event.depth && !reviewing
            ? {
                minimumUntil: performance.now() + backTiming.minimum,
                far: false,
              }
            : null,
        );
      } else if (!event.depth) {
        setBackShortcut(null);
      } else if (event.scrollScreens !== null && latest.current?.y !== pos.y) {
        const distance = event.scrollScreens;
        setBackShortcut((current) =>
          current
            ? { ...current, far: distance >= backTiming.screens }
            : null,
        );
      }
      previousDepth.current = event.depth;
      latest.current = pos;
    },
  }));
  // 快捷入口与返回栈分离。使用鼠标或键盘操作时保留当前目标。
  useEffect(() => {
    if (!backShortcut || finding) return;
    let timer: number;
    function expire() {
      const button = shortcutButton.current;
      if (
        button &&
        (button === hoveredButton.current || button.matches(":focus-visible"))
      ) {
        timer = window.setTimeout(expire, 500);
      } else {
        setBackShortcut(null);
      }
    }
    const delay = backShortcut.far
      ? Math.max(
          backShortcut.minimumUntil - performance.now(),
          backTiming.settle,
        )
      : backTiming.idle;
    timer = window.setTimeout(expire, delay);
    return () => window.clearTimeout(timer);
  }, [backShortcut, finding]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      // 点击浮层外的撤销提示时，保留正在整理的列表和输入焦点。
      if (
        editingMarks &&
        event.target instanceof Element &&
        event.target.closest("[data-sonner-toast]")
      )
        return;
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const tools = root.current;
    const list = tools?.querySelector<HTMLElement>(".reading-list");
    const release = tools && list ? bindScrollBoundary(tools, list) : undefined;
    document.addEventListener("pointerdown", dismiss);
    root.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
    return () => {
      release?.();
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open, project, reviewing, bookmarks, editingMarks]);
  const [lastView, setLastView] = useState(view);
  const issuePanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (issuePanel.current) return bindScrollBoundary(issuePanel.current);
  }, [open, bookmarks, project, issues]);
  if (lastView !== view) {
    setLastView(view);
    setDigits("");
    setBackShortcut(null);
    setOpen(false);
    setPresenting(false);
    setBlackout(false);
    setTool("browse");
    setSpotlightActive(false);
    setSpotlightPicking(false);
    setQuickLaser(false);
    setFinding(false);
    setTab("contents");
  }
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
  function returnToPrevious() {
    setOpen(false);
    returning.current = true;
    setBackShortcut(null);
    trigger.current?.focus({ preventScroll: true });
    send({ type: "return-position" });
  }
  function scrollToTop() {
    setOpen(false);
    returning.current = false;
    trigger.current?.focus({ preventScroll: true });
    try {
      if (!temporary.current && view === "read")
        localStorage.removeItem(storageKey);
    } catch {
      /* 存储不可用时仍可回到顶部。 */
    }
    send({ type: "scroll-top" });
  }
  const pad = (num: number) => String(num).padStart(2, "0");
  // 返回刚才的位置与回到顶部共用底栏左侧唯一圆钮槽位，互不挤占、零跳动。
  const navMode =
    !reviewing && !presenting && !open && !finding && !spotlightPicking
      ? backShortcut
        ? "back"
        : showBackToTop
          ? "top"
          : null
      : null;
  const effectiveTool: PresentTool =
    spotlightActive && spotlightPicking ? "browse" : tool;
  const useMarksPaging = owner && marks.length > 0;
  return (
    <div
      className="reading-tools type-caption"
      ref={root}
      data-view={view}
      data-presenting={presenting || undefined}
    >
      {digits && (
        <span className="reading-pill chapter-jump" role="status">
          {digits}　{sections[Number(digits) - 1]?.sectionTitle ?? "无此章节"}
        </span>
      )}
      {finding && (
        <ReadingFind
          results={results}
          send={send}
          count={count}
          restore={
            filtersChanged && back
              ? () => {
                  setFinding(false);
                  returnToPrevious();
                }
              : undefined
          }
          close={() => setFinding(false)}
        />
      )}
      {!reviewing && (
        <>
          {spotlightActive && (
            <ReadingSpotlight
              mode={spotlightMode}
              picking={spotlightPicking}
              interactiveGrips={tool === "browse"}
              followPoint={followPoint}
              followRadius={followRadius}
              scroll={scrollPos}
              probeRect={probe.rect}
              probeScroll={probe.scroll}
              onLock={() => setSpotlightPicking(false)}
              onStartPick={() => setSpotlightPicking(true)}
              onExit={() => {
                setSpotlightActive(false);
                setSpotlightPicking(false);
              }}
              onProbe={(x, y) => {
                const off = frameOffset();
                send({
                  type: "probe-focus-target",
                  x: x - off.left,
                  y: y - off.top,
                });
              }}
              onWheelForward={handleWheelForward}
            />
          )}
          {hasOverlay && (
            <ReadingPointer
              tool={effectiveTool}
              quickLaser={quickLaser && tool === "browse"}
              penColor={penColor}
              echoPoint={followPoint}
              scroll={scrollPos}
              undoRef={undoInk}
              clearRef={clearInk}
              onInkChange={setCanUndoInk}
              onWheelForward={handleWheelForward}
            />
          )}
          {navMode && (
            <button
              ref={shortcutButton}
              onPointerEnter={(event) => {
                if (navMode === "back") {
                  hoveredButton.current = event.currentTarget;
                  send({ type: "watch-reading-entry" });
                }
              }}
              onPointerLeave={() => {
                hoveredButton.current = null;
              }}
              type="button"
              className="reading-pill"
              aria-label={navMode === "back" ? "返回刚才的位置" : "回到顶部"}
              data-hint={navMode === "back" ? "返回刚才的位置" : "回到顶部"}
              onClick={navMode === "back" ? returnToPrevious : scrollToTop}
            >
              {navMode === "back" ? (
                <IconUndo className="size-4" />
              ) : (
                <IconArrowUpToLine className="size-4" />
              )}
            </button>
          )}
          {presenting ? (
            <PresenterDock
              tool={tool}
              onToolChange={(next) => {
                setOpen(false);
                setTool(next);
              }}
              penColor={penColor}
              onPenColorChange={setPenColor}
              spotlightActive={spotlightActive}
              spotlightMode={spotlightMode}
              spotlightLocked={!spotlightPicking}
              onToggleSpotlight={toggleSpotlight}
              onSpotlightModeChange={switchSpotlightMode}
              onReselectSpotlight={() => setSpotlightPicking(true)}
              hasInk={canUndoInk}
              onUndoInk={() => {
                undoInk.current?.();
              }}
              onClearInk={() => {
                clearInk.current?.();
              }}
              pageCurrent={
                useMarksPaging ? Math.max(0, cursor) : cards.current
              }
              pageTotal={useMarksPaging ? marks.length : cards.total}
              pageKind={useMarksPaging ? "marks" : "cards"}
              onStep={stepPresentation}
              contentsOpen={open}
              onToggleContents={() => {
                setFinding(false);
                if (!open) setTab("contents");
                setOpen(!open);
              }}
              blackout={blackout}
              onToggleBlackout={() => {
                setOpen(false);
                setBlackout((b) => !b);
              }}
              fullscreen={fullscreen}
              onToggleFullscreen={toggleFullscreen}
              onExit={exitPresentation}
            />
          ) : (
            <div className="reading-dock" role="group" aria-label="阅读与讲解">
              <button
                type="button"
                aria-label="演讲模式"
                data-hint="演讲模式"
                className="review-tool-icon-btn"
                onClick={enterPresentation}
              >
                <IconPresentation className="size-4" />
              </button>
              {onToggleReview && (
                <button
                  type="button"
                  aria-label="审阅"
                  data-hint="审阅"
                  aria-pressed={reviewOpen}
                  className="review-tool-icon-btn"
                  onClick={() => {
                    setOpen(false);
                    setFinding(false);
                    onToggleReview();
                  }}
                >
                  <IconMessageSquare className="size-4" />
                </button>
              )}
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
          )}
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
                  <StableButtonLabel
                    className="gap-[var(--space-1)]"
                    active={
                      copied ? (
                        <>
                          <IconCheck />
                          已复制
                        </>
                      ) : (
                        <>
                          <IconPin />
                          分享位置
                        </>
                      )
                    }
                    states={[
                      { icon: <IconPin />, text: "分享位置" },
                      { icon: <IconCheck />, text: "已复制" },
                    ]}
                  />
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
                              type="button"
                              className="mark-move"
                              disabled={!i}
                              aria-label={"上移标记 " + (i + 1)}
                              onClick={() => moveMark(i, i - 1)}
                            >
                              <IconArrowUp className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              className="mark-move"
                              disabled={i === marks.length - 1}
                              aria-label={"下移标记 " + (i + 1)}
                              onClick={() => moveMark(i, i + 1)}
                            >
                              <IconArrowDown className="size-3.5" />
                            </button>
                            <input
                              className="reading-mark-input min-w-0 flex-1"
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
                            type="button"
                            aria-current={cursor === i}
                            onClick={() => jumpToMark(i)}
                          >
                            <span>{pad(i + 1)}</span>
                            {mark.label?.trim() ||
                              sections[mark.sectionIndex]?.sectionTitle ||
                              "讲解标记"}
                          </button>
                        )}
                        {editingMarks && (
                          <>
                            <button
                              type="button"
                              className="mark-refresh"
                              aria-label={"更新为当前位置 " + (i + 1)}
                              onClick={() => {
                                const pos = latest.current;
                                if (!pos) return;
                                saveMarks(
                                  marks.map((m) =>
                                    m === mark
                                      ? {
                                          ...pos,
                                          markId: mark.markId,
                                          label: mark.label,
                                        }
                                      : m,
                                  ),
                                );
                                toast.success("已更新标记");
                              }}
                            >
                              更新
                            </button>
                            <button
                              aria-label={"移除讲解标记 " + (i + 1)}
                              onClick={() => {
                                saveMarks(marks.filter((m) => m !== mark));
                                showReviewUndo("已移除标记", () => {
                                  const next = [...savedMarks.current];
                                  next.splice(i, 0, mark);
                                  saveMarks(next);
                                });
                              }}
                            >
                              <IconClose className="size-4" />
                            </button>
                          </>
                        )}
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
                            if (!presenting) {
                              setTool("browse");
                              setSpotlightActive(false);
                            }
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
                  {owner && (
                    <button
                      disabled={checking}
                      aria-busy={checking}
                      onClick={() => {
                        setIssues([]);
                        setPassed(false);
                        setChecking(true);
                        send({ type: "preflight" });
                      }}
                    >
                      <StableButtonLabel
                        active={checking ? "检查中…" : passed ? "检查完成" : "会前自检"}
                        states={["会前自检", "检查中…", "检查完成"]}
                      />
                    </button>
                  )}
                  {start && detour && cursor >= 0 && !reviewing && (
                    <button onClick={() => jumpToMark(cursor)}>继续讲解</button>
                  )}
                  {back && (
                    <button onClick={returnToPrevious}>
                      <IconUndo className="size-4" />
                      返回刚才的位置
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (!presenting) {
                        setTool("browse");
                        setSpotlightActive(false);
                      }
                      send({ type: "reset-section", sectionIndex: index });
                      setOpen(false);
                    }}
                  >
                    恢复本节
                  </button>
                </div>
              )}
              {!project && !bookmarks && owner && issues.length > 0 && (
                <div ref={issuePanel} className="reading-issues" role="status">
                  {issues.map((key) => {
                    const [kind, section] = key.split(":");
                    return (
                      <button
                        key={key}
                        disabled={!section}
                        onClick={() => {
                          send({ type: "locate-issue", key });
                          setOpen(false);
                        }}
                      >
                        {checkLabels[kind] ?? "检查未完成"}
                        {section && " · 第 " + (Number(section) + 1) + " 节"}
                      </button>
                    );
                  })}
                  <button
                    onClick={async () => {
                      try {
                        await writeClipboardText(
                          issues
                            .map((key) => {
                              const [kind, section] = key.split(":");
                              return [
                                checkLabels[kind],
                                sections[Number(section)]?.sectionTitle,
                              ]
                                .filter(Boolean)
                                .join(" · ");
                            })
                            .join("\n"),
                        );
                        toast.success("已复制");
                      } catch {
                        toast.error("复制失败，请重试");
                      }
                    }}
                  >
                    复制清单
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
                            if (!presenting) {
                              setTool("browse");
                              setSpotlightActive(false);
                            }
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
                            type="button"
                            aria-keyshortcuts="Alt+ArrowUp"
                            disabled={cursor <= 0}
                            onClick={() => jumpToMark(cursor - 1)}
                          >
                            上一个
                          </button>
                          <button
                            type="button"
                            aria-keyshortcuts="Alt+ArrowDown"
                            disabled={cursor >= marks.length - 1}
                            onClick={() => jumpToMark(cursor + 1)}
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
