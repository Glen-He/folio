"use client";

import { useReviewUnread } from "./review-unread";
import { bindScrollBoundary } from "@/shared/ui/scroll-boundary";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { showReviewUndo } from "./review-undo";
import { ReviewChapterMenu } from "./review-chapter-menu";
import { ReviewQueue } from "./review-queue";
import {
  ReadingTools,
  readingStorageKey,
  savedReadingPosition,
  type ReadingHandle,
} from "./reading-tools";
import { reviewMarkColor } from "./review-mark-color";
import type { DisplayMode } from "@/features/reports/display-mode";
import {
  ReportFrame,
  type ReportReviewChannel,
} from "@/features/reports/viewer/report-frame";
import {
  REVIEW_MARK_COLORS,
  DEFAULT_REVIEW_MARK_COLOR,
  describeShapesLabel,
  sanitizeReviewAnchor,
  type AnnotationShapePayload,
  type ProjectReport,
  type ProposedReviewAnchor,
  type ReviewDrawTool,
  type ReviewIframeEvent,
  type ReviewMarkColor,
  type ReviewOverlayItem,
  type ReviewParentCommand,
  type ReviewSectionOutline,
  type ReviewShortcutAction,
  type TextQuotePayload,
} from "@/features/reports/viewer/report-review-protocol";
import {
  IconChevronLeft,
  IconChevronRight,
  IconMessageSquare,
} from "@/shared/ui/icons";
import { Modal } from "@/shared/ui/modal/modal";
import {
  fetchReviewDetail,
  fetchReviewList,
  patchReviewItem,
  patchReviewMeta,
  postCreateReview,
  postCreateReviewItem,
  postCreateReviewReply,
  requestDeleteReview,
  requestDeleteReviewItem,
  requestDeleteReviewReply,
} from "@/features/reviews/review-client";
import type {
  ReviewCategory,
  ReviewDetailView,
  ReviewItemView,
  ReviewResolution,
  ReviewSummaryView,
  ReviewVerdict,
} from "@/features/reviews/review-types";
import { ReviewDetailPanel } from "./review-detail-panel";
import {
  initialQuery,
  selectReviewItems,
  type ReviewStatusFilter,
} from "../review-selection";
import {
  ReviewListPanel,
  type PendingReviewDraftConfig,
} from "./review-list-panel";
import { ReviewDrawingToolbar } from "./review-toolbar";
import { ReviewUnlockPanel } from "./review-unlock-panel";

type DrawerMode =
  | { kind: "list" }
  | { kind: "locked"; review: ReviewSummaryView }
  | { kind: "detail"; review: ReviewDetailView }
  | { kind: "new"; config: PendingReviewDraftConfig };

type EditableItemPayload = AnnotationShapePayload | TextQuotePayload;

type PendingExitAction = "close-drawer" | "back-to-list";

type HistoryEntry =
  | {
      kind: "draft";
      cancelledBody?: string;
      before: ProposedReviewAnchor | null;
      after: ProposedReviewAnchor | null;
    }
  | {
      kind: "item-anchor";
      reviewCode: string;
      itemId: string;
      before: EditableItemPayload;
      after: EditableItemPayload;
    };

const MAX_HISTORY = 40;
const subscribeNoop = () => () => {};
function withItems(
  review: ReviewDetailView,
  items: ReviewItemView[],
): DrawerMode {
  const openCount = items.filter((item) => item.resolution === "open").length;
  return {
    kind: "detail",
    review: {
      ...review,
      items,
      itemCount: items.length,
      openCount,
      resolvedCount: items.filter((item) => item.resolution === "resolved")
        .length,
    },
  };
}

const REVIEW_SEEN_STORAGE_KEY = "workspace:v1:review-seen";

function readSeenMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(REVIEW_SEEN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeReviewSeen(
  code: string,
  updatedAt?: string,
): Record<string, number> {
  const map = readSeenMap();
  const ts = Math.max(
    Date.now(),
    updatedAt && Number.isFinite(Date.parse(updatedAt))
      ? Date.parse(updatedAt)
      : 0,
  );
  map[code] = ts;
  const entries = Object.entries(map);
  if (entries.length > 200) {
    entries.sort((a, b) => b[1] - a[1]);
    const trimmed = Object.fromEntries(entries.slice(0, 200));
    try {
      window.localStorage.setItem(
        REVIEW_SEEN_STORAGE_KEY,
        JSON.stringify(trimmed),
      );
    } catch {
      // 忽略配额异常
    }
    return trimmed;
  }
  try {
    window.localStorage.setItem(REVIEW_SEEN_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略配额异常
  }
  return map;
}

function draftKeyForDetail(revisionId: string, code: string): string {
  return `workspace:v1:review-draft:${revisionId}:${code}`;
}

function draftKeyForNew(revisionId: string, title: string): string {
  return `workspace:v1:review-draft:new:${revisionId}:${title}`;
}

function readStoredDraft(key: string): {
  draftAnchor: ProposedReviewAnchor | null;
  draftBody: string;
} | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      anchorType?: unknown;
      anchorPayload?: unknown;
      body?: unknown;
    };
    const anchor =
      parsed.anchorType !== undefined
        ? sanitizeReviewAnchor(parsed.anchorType, parsed.anchorPayload)
        : null;
    const body =
      typeof parsed.body === "string" ? parsed.body.slice(0, 2000) : "";
    if (!anchor && body.trim().length === 0) return null;
    return { draftAnchor: anchor, draftBody: body };
  } catch {
    return null;
  }
}

function writeStoredDraft(
  key: string,
  anchor: ProposedReviewAnchor | null,
  body: string,
) {
  try {
    if (!anchor && body.trim().length === 0) {
      window.sessionStorage.removeItem(key);
      return;
    }
    window.sessionStorage.setItem(
      key,
      JSON.stringify({
        anchorType: anchor?.anchorType,
        anchorPayload: anchor?.anchorPayload,
        body,
      }),
    );
  } catch {
    // 忽略隐私模式或配额异常
  }
}

function removeStoredDraft(key: string | null) {
  if (!key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // 忽略存储异常
  }
}

function syncUrlReviewParam(code: string | null, itemId?: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (code) url.searchParams.set("r", code);
  else url.searchParams.delete("r");
  if (code && itemId) url.searchParams.set("ri", itemId);
  else url.searchParams.delete("ri");
  url.searchParams.delete("reviews");
  window.history.replaceState(
    null,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function sameContainer(
  a: AnnotationShapePayload["container"],
  b: AnnotationShapePayload["container"],
): boolean {
  if (a.containerTag === "__page__" && b.containerTag === "__page__") {
    return true;
  }
  if (a.containerTag === "__card__" && b.containerTag === "__card__") {
    if (a.elementId && b.elementId) return a.elementId === b.elementId;
    return (
      a.sectionTitle === b.sectionTitle && a.sectionIndex === b.sectionIndex
    );
  }
  return (
    a.containerTag === b.containerTag &&
    a.containerClass === b.containerClass &&
    a.containerIndex === b.containerIndex &&
    a.sectionIndex === b.sectionIndex &&
    a.elementId === b.elementId &&
    a.detailsSummary === b.detailsSummary
  );
}

/**
 * 汇报阅读 + 审阅批注完整工作区：
 * - 统一服务作者查看页（/view/[slug]）、单链接分享页（/share/[token]）与分享面板条目页；
 * - 底部截图式工具栏支持连续绘制、拖拽移动与拉角缩放、撤销与重做；
 * - 关闭审阅面板后彻底释放覆盖层，零阻塞原汇报交互。
 */
export function ReportReviewViewer({
  src,
  revisionId,
  projectReports = [],
  title,
  bridgeToken,
  displayMode,
  downloadUrl,
  downloadTitle,
  headerSlot,
  reviewAccessToken,
  isOwner,
  defaultReviewerName = "",
  initialReviewCode,
  initialItemId = null,
  initialOpenDrawer = false,
}: {
  src: string;
  revisionId: string;
  projectReports?: ProjectReport[];
  title: string;
  bridgeToken: string;
  displayMode: DisplayMode;
  downloadUrl?: string;
  downloadTitle?: string;
  headerSlot?: ReactNode;
  reviewAccessToken: string;
  isOwner: boolean;
  defaultReviewerName?: string;
  initialReviewCode?: string | null;
  initialItemId?: string | null;
  initialOpenDrawer?: boolean;
}) {
  const readingRef = useRef<ReadingHandle>(null);
  const [readingRestored, setReadingRestored] = useState(false);
  const revealReading = useCallback(() => setReadingRestored(true), []);
  const skipResume = Boolean(initialReviewCode || initialOpenDrawer);
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const storageKey = readingStorageKey(revisionId, isOwner);
  // 仅在客户端首次确定本机是否存在续读进度，无续读时直接以正常可见态挂载 iframe。
  const frameMode = useMemo<"pending" | "direct" | "resume">(() => {
    if (displayMode !== "frame" || skipResume) return "direct";
    if (!hydrated) return "pending";
    return savedReadingPosition(storageKey) ? "resume" : "direct";
  }, [displayMode, skipResume, hydrated, storageKey]);
  const restoring = frameMode === "resume" && !readingRestored;
  const [sectionIndex, setSectionIndex] = useState(0);
  const [canReturn, setCanReturn] = useState(false);
  const returnLeft = useRef<number[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(
    Boolean(initialReviewCode) || initialOpenDrawer,
  );
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [pendingDeletes, setPendingDeletes] = useState<ReviewItemView[]>([]);
  const [rawMode, setMode] = useState<DrawerMode>({ kind: "list" });
  // 删除宽限期只隐藏对应条目，重新进入详情或同步列表也不提前提交。
  const mode = useMemo<DrawerMode>(() => {
    if (rawMode.kind !== "detail" || !pendingDeletes.length) return rawMode;
    const items = rawMode.review.items.filter(
      (item) => !pendingDeletes.some((p) => p.id === item.id),
    );
    return withItems(rawMode.review, items);
  }, [rawMode, pendingDeletes]);
  const [reviews, setReviews] = useState<ReviewSummaryView[]>([]);
  const [seenMap, setSeenMap] = useState<Record<string, number>>({});
  const [listLoading, setListLoading] = useState(drawerOpen);
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const [listError, setListError] = useState("");

  const [queue, setQueue] = useState<ReviewDetailView[] | null>(null);
  const [queueFailed, setQueueFailed] = useState(false);
  const [queueSearch, setQueueSearch] = useState("");
  const [queueSection, setQueueSection] = useState("");
  const inQueue = mode.kind === "list" && queue !== null;
  const queueGeneration = useRef(0);
  const [queueOrigin, setQueueOrigin] = useState<{
    id: string;
    top: number;
  } | null>(null);
  async function openQueue(reset = true) {
    const generation = ++queueGeneration.current;
    const request = ++detailRequest.current;
    const targets = reviews.filter((r) => r.unlocked && r.openCount > 0);
    const rows: ReviewDetailView[] = [];
    let failed = false;
    if (reset) {
      setQueueOrigin(null);
      setQueueSearch("");
      setQueueSection("");
      setActiveItemId(null);
    }
    setQueue(null);
    setListLoading(true);
    for (let i = 0; i < targets.length; i += 4) {
      const batch = await Promise.all(
        targets
          .slice(i, i + 4)
          .map((r) => fetchReviewDetail(reviewAccessToken, r.code)),
      );
      if (
        generation !== queueGeneration.current ||
        request !== detailRequest.current
      ) {
        setListLoading(false);
        return;
      }
      for (const res of batch) {
        if (res.ok && res.data.status === "ok") {
          const detail = res.data.review;
          rows.push({
            ...detail,
            items: detail.items.filter(
              (item) => !pendingDeletesRef.current.has(item.id),
            ),
          });
        } else failed = true;
      }
    }
    setListLoading(false);
    setQueueFailed(failed);
    setQueue(rows);
  }
  const [showMarks, setShowMarks] = useState(true);
  const [query, setQuery] = useState(() => initialQuery(isOwner));
  const [continuous, setContinuous] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ReviewStatusFilter>("open");
  const [tool, setTool] = useState<ReviewDrawTool>("pointer");
  const [color, setColor] = useState<ReviewMarkColor>(
    DEFAULT_REVIEW_MARK_COLOR,
  );
  const preferredOrder = useRef(initialQuery(isOwner).order);
  function storePref(key: string, value: string) {
    try {
      localStorage.setItem("workspace:v1:review-pref:" + key, value);
    } catch {}
  }
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const read = (key: string) =>
          localStorage.getItem("workspace:v1:review-pref:" + key);
        const order = read("order"),
          chosen = read("color");
        if (order === "document" || order === "created") {
          preferredOrder.current = order;
          setQuery((q) => ({ ...q, order }));
        }
        if (chosen && Object.hasOwn(REVIEW_MARK_COLORS, chosen))
          setColor(chosen as ReviewMarkColor);
        setContinuous(read("continuous") !== "off");
      } catch {}
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [reply, setReply] = useState<{ itemId: string; body: string } | null>(
    null,
  );
  const [editBody, setEditBody] = useState("");
  const [reanchoringItemId, setReanchoringItemId] = useState<string | null>(
    null,
  );
  const [selectedShapeIndex, setSelectedShapeIndex] = useState<number | null>(
    null,
  );
  const [sections, setSections] = useState<ReviewSectionOutline[]>([]);
  const [orphanedIds, setOrphanedIds] = useState<Set<string>>(new Set());
  const [draftAnchor, setDraftAnchor] = useState<ProposedReviewAnchor | null>(
    null,
  );
  const [draftBody, setDraftBody] = useState("");
  const [pendingExit, setPendingExit] = useState<PendingExitAction | null>(
    null,
  );
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  const [submittingItem, setSubmittingItem] = useState(false);

  const channelRef = useRef<ReportReviewChannel | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const canvasPaneRef = useRef<HTMLDivElement | null>(null);
  const [floating, setFloating] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);
  const initialHandledRef = useRef(false);
  const iframeReadyRef = useRef(false);
  const pendingFocusItemIdRef = useRef<string | null>(initialItemId);
  const draftAnchorRef = useRef<ProposedReviewAnchor | null>(null);
  const draftBodyRef = useRef<string>(draftBody);
  const modeRef = useRef<DrawerMode>(mode);
  const toolRef = useRef<ReviewDrawTool>(tool);
  const statusFilterRef = useRef<ReviewStatusFilter>(statusFilter);
  const selectedShapeIndexRef = useRef<number | null>(selectedShapeIndex);
  const reanchoringItemIdRef = useRef<string | null>(reanchoringItemId);
  const editingItemIdRef = useRef<string | null>(editingItemId);
  const submittingItemRef = useRef<boolean>(submittingItem);
  const spacePanRef = useRef<boolean>(false);
  const lastAutoSyncRef = useRef<number>(0);
  const pendingDeletesRef = useRef<
    Map<string, { reviewCode: string; dismiss: () => void }>
  >(new Map());
  const submitDraftActionRef = useRef<(bodyOverride?: string) => void>(
    () => {},
  );
  const cancelDraftActionRef = useRef<() => void>(() => {});

  // 只测工作区，不让面板的显隐反过来改变断点。
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const css = getComputedStyle(el);
      const pixels = (name: string) => parseFloat(css.getPropertyValue(name));
      const span =
        pixels("--report-content-width") +
        pixels("--review-panel-width") +
        pixels("--review-gutter") +
        2 * pixels("--review-min-edge");
      setFloating(entry.contentRect.width < span);
      setNarrow(entry.contentRect.width < 900);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const drawerVisible = drawerOpen && !drawerCollapsed;
  const isFloatingDrawer = drawerVisible && floating;

  // 退出悬浮模式或关闭抽屉时归零横向平移偏移。
  useEffect(() => {
    if (!isFloatingDrawer && canvasPaneRef.current) {
      canvasPaneRef.current.scrollLeft = 0;
    }
  }, [isFloatingDrawer]);

  useEffect(() => {
    draftAnchorRef.current = draftAnchor;
  }, [draftAnchor]);

  useEffect(() => {
    draftBodyRef.current = draftBody;
  }, [draftBody]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);

  useEffect(() => {
    statusFilterRef.current = statusFilter;
  }, [statusFilter]);

  useEffect(() => {
    selectedShapeIndexRef.current = selectedShapeIndex;
  }, [selectedShapeIndex]);

  useEffect(() => {
    reanchoringItemIdRef.current = reanchoringItemId;
  }, [reanchoringItemId]);

  useEffect(() => {
    editingItemIdRef.current = editingItemId;
  }, [editingItemId]);

  useEffect(() => {
    submittingItemRef.current = submittingItem;
  }, [submittingItem]);

  const markSeen = useCallback((code: string, updatedAt?: string) => {
    setSeenMap(writeReviewSeen(code, updatedAt));
  }, []);

  const clearHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const pushHistory = useCallback((entry: HistoryEntry) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), entry]);
    setRedoStack([]);
  }, []);

  const loadList = useCallback(
    async (options?: { silent?: boolean }) => {
      const request = ++listRequest.current;
      const silent = Boolean(options?.silent);
      if (!silent) {
        setListLoading(true);
        setListError("");
      }
      const res = await fetchReviewList(reviewAccessToken);
      if (request !== listRequest.current) return null;
      setListLoading(false);
      if (!res.ok) {
        if (!silent) setListError(res.error);
        return null;
      }
      setListError("");
      setReviews(res.data.reviews);
      setSeenMap(readSeenMap());
      return res.data.reviews;
    },
    [reviewAccessToken],
  );

  const applyRestoredDraft = useCallback(
    (key: string, fallbackAnchor: ProposedReviewAnchor | null = null) => {
      const stored = readStoredDraft(key);
      if (stored) {
        setDraftAnchor(stored.draftAnchor);
        setDraftBody(stored.draftBody);
        setSelectedShapeIndex(
          stored.draftAnchor?.anchorType === "annotation_shape"
            ? stored.draftAnchor.anchorPayload.shapes.length - 1
            : null,
        );
      } else {
        setDraftAnchor(fallbackAnchor);
        setDraftBody("");
        setSelectedShapeIndex(null);
      }
    },
    [],
  );

  const applyPendingDeepLink = useCallback((detail: ReviewDetailView) => {
    const targetId = pendingFocusItemIdRef.current;
    if (!targetId) return;
    const hit = detail.items.find((i) => i.id === targetId);
    if (!hit) {
      pendingFocusItemIdRef.current = null;
      return;
    }
    if (hit.resolution !== "open" && statusFilterRef.current === "open") {
      setStatusFilter("all");
    }
    setActiveItemId(hit.id);
    if (hit.anchorType === "document") {
      pendingFocusItemIdRef.current = null;
      return;
    }
    if (iframeReadyRef.current) {
      pendingFocusItemIdRef.current = null;
      window.setTimeout(() => {
        channelRef.current?.send({ type: "focus-item", itemId: hit.id });
      }, 80);
    }
  }, []);

  const commitPendingDelete = useCallback(
    async (itemId: string) => {
      const pending = pendingDeletesRef.current.get(itemId);
      if (!pending) return;
      pendingDeletesRef.current.delete(itemId);
      pending.dismiss();
      const res = await requestDeleteReviewItem(
        reviewAccessToken,
        pending.reviewCode,
        itemId,
      );
      if (res.ok) {
        setMode((cur) => {
          if (cur.kind !== "detail" || cur.review.code !== pending.reviewCode)
            return cur;
          const items = cur.review.items.filter((item) => item.id !== itemId);
          return withItems(cur.review, items);
        });
      } else {
        toast.error(res.error);
      }
      setPendingDeletes((prev) => prev.filter((item) => item.id !== itemId));
      void loadList({ silent: true });
    },
    [loadList, reviewAccessToken],
  );

  useEffect(() => {
    // 抽屉内导航不结束宽限期。只有整个文档退出时才提前结算并同步撤下操作。
    function onPageHide() {
      for (const id of pendingDeletesRef.current.keys())
        void commitPendingDelete(id);
    }
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [commitPendingDelete]);

  const restoreEditors = useCallback(
    (review: ReviewDetailView) => {
      const key = draftKeyForDetail(revisionId, review.code) + ":editors";
      try {
        const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
        if (!value) return;
        const edit = review.items.find((i) => i.id === value.edit?.itemId);
        const thread = review.items.find((i) => i.id === value.reply?.itemId);
        if (edit && typeof value.edit.body === "string" && !review.locked) {
          setEditingItemId(edit.id);
          setEditBody(value.edit.body);
        }
        if (
          thread &&
          typeof value.reply.body === "string" &&
          (!review.locked || isOwner)
        ) {
          setReply({ itemId: thread.id, body: value.reply.body });
        }
        if (edit || thread) {
          setStatusFilter("all");
          if (!pendingFocusItemIdRef.current)
            setActiveItemId(edit?.id ?? thread!.id);
        }
      } catch {
        /* 存储不可用时跳过恢复。 */
      }
    },
    [revisionId, isOwner],
  );

  const openReviewByCode = useCallback(
    async (code: string) => {
      const request = ++detailRequest.current;
      const res = await fetchReviewDetail(reviewAccessToken, code);
      if (request !== detailRequest.current) return;
      if (!res.ok) {
        toast.error(res.error);
        pendingFocusItemIdRef.current = null;
        setQueue((all) => all?.filter((r) => r.code !== code) ?? null);
        setMode({ kind: "list" });
        syncUrlReviewParam(null);
        return;
      }
      setActiveItemId(null);
      setHoveredItemId(null);
      setEditingItemId(null);
      setReanchoringItemId(null);
      setDrawerCollapsed(false);
      setStatusFilter("open");
      setQuery({ ...initialQuery(isOwner), order: preferredOrder.current });
      clearHistory();
      if (res.data.status === "locked") {
        setQueue((all) => all?.filter((r) => r.code !== code) ?? null);
        setDraftAnchor(null);
        setDraftBody("");
        setSelectedShapeIndex(null);
        setMode({ kind: "locked", review: res.data.review });
        syncUrlReviewParam(code, pendingFocusItemIdRef.current);
      } else {
        markSeen(res.data.review.code, res.data.review.updatedAt);
        if (!res.data.review.locked) {
          applyRestoredDraft(
            draftKeyForDetail(revisionId, res.data.review.code),
          );
        } else {
          setDraftAnchor(null);
          setDraftBody("");
          setSelectedShapeIndex(null);
        }
        restoreEditors(res.data.review);
        setMode({ kind: "detail", review: res.data.review });
        syncUrlReviewParam(code, pendingFocusItemIdRef.current);
        applyPendingDeepLink(res.data.review);
      }
    },
    [
      applyPendingDeepLink,
      applyRestoredDraft,
      restoreEditors,
      isOwner,
      clearHistory,
      revisionId,
      markSeen,
      reviewAccessToken,
    ],
  );

  const applyItemAnchorLocal = useCallback(
    (itemId: string, anchorPayload: EditableItemPayload) => {
      setMode((cur) => {
        if (cur.kind !== "detail") return cur;
        return {
          kind: "detail",
          review: {
            ...cur.review,
            items: cur.review.items.map((i) =>
              i.id === itemId ? { ...i, anchorPayload } : i,
            ),
          },
        };
      });
    },
    [],
  );

  const persistItemAnchor = useCallback(
    async (
      reviewCode: string,
      itemId: string,
      anchorPayload: EditableItemPayload,
      fallbackPayload: EditableItemPayload,
    ) => {
      const res = await patchReviewItem(reviewAccessToken, reviewCode, itemId, {
        anchorPayload,
      });
      if (!res.ok) {
        applyItemAnchorLocal(itemId, fallbackPayload);
        toast.error(res.error);
      } else {
        const saved = res.data.item;
        markSeen(reviewCode, saved.updatedAt);
        setMode((cur) =>
          cur.kind === "detail" && cur.review.code === reviewCode
            ? withItems(
                cur.review,
                cur.review.items.map((i) =>
                  i.id === itemId ? { ...i, updatedAt: saved.updatedAt } : i,
                ),
              )
            : cur,
        );
      }
    },
    [applyItemAnchorLocal, markSeen, reviewAccessToken],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const entry = undoStack[undoStack.length - 1]!;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), entry]);
    if (entry.kind === "draft") {
      setDraftAnchor(entry.before);
      if (entry.cancelledBody !== undefined) setDraftBody(entry.cancelledBody);
    } else {
      applyItemAnchorLocal(entry.itemId, entry.before);
      void persistItemAnchor(
        entry.reviewCode,
        entry.itemId,
        entry.before,
        entry.after,
      );
    }
  }, [applyItemAnchorLocal, persistItemAnchor, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const entry = redoStack[redoStack.length - 1]!;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), entry]);
    if (entry.kind === "draft") {
      setDraftAnchor(entry.after);
      if (entry.cancelledBody !== undefined) setDraftBody("");
    } else {
      applyItemAnchorLocal(entry.itemId, entry.after);
      void persistItemAnchor(
        entry.reviewCode,
        entry.itemId,
        entry.after,
        entry.before,
      );
    }
  }, [applyItemAnchorLocal, persistItemAnchor, redoStack]);

  // 切回标签页或重新聚焦窗口时节流静默同步最新批注与回复（保留本地未保存草稿与待撤销删除项）。
  useEffect(() => {
    let active = true;
    function silentSync() {
      if (document.visibilityState !== "visible" || !drawerOpen) return;
      if (
        submittingItemRef.current ||
        editingItemIdRef.current ||
        reply?.body.trim() ||
        draftAnchorRef.current ||
        draftBodyRef.current.trim()
      )
        return;
      const now = Date.now();
      if (now - lastAutoSyncRef.current < 4000) return;
      lastAutoSyncRef.current = now;
      void loadList({ silent: true });
      const curMode = modeRef.current;
      if (curMode.kind === "detail") {
        const targetCode = curMode.review.code;
        void fetchReviewDetail(reviewAccessToken, targetCode).then((res) => {
          if (!active) return;
          if (!res.ok) {
            if (res.code === "REPORT_CHANGED")
              toast.error(res.error, { id: "review-version" });
            return;
          }
          if (res.data.status !== "ok") return;
          if (
            submittingItemRef.current ||
            editingItemIdRef.current ||
            draftAnchorRef.current ||
            draftBodyRef.current.trim()
          )
            return;
          const incoming = res.data.review;
          setMode((cur) => {
            if (cur.kind !== "detail" || cur.review.code !== targetCode) {
              return cur;
            }
            const curReplyTotal = cur.review.items.reduce(
              (acc, i) => acc + i.replies.length,
              0,
            );
            const nextReplyTotal = incoming.items.reduce(
              (acc, i) => acc + i.replies.length,
              0,
            );
            if (
              cur.review.updatedAt === incoming.updatedAt &&
              cur.review.itemCount === incoming.itemCount &&
              cur.review.openCount === incoming.openCount &&
              curReplyTotal === nextReplyTotal
            ) {
              return cur;
            }
            return { kind: "detail", review: incoming };
          });
        });
      }
    }
    document.addEventListener("visibilitychange", silentSync);
    window.addEventListener("focus", silentSync);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", silentSync);
      window.removeEventListener("focus", silentSync);
    };
  }, [drawerOpen, loadList, reply, reviewAccessToken]);

  // 首次打开（直达 ?r=<code>&ri=<itemId> 或从工作台点击待审阅徽标进入）自动拉取列表或目标记录。
  useEffect(() => {
    if (!drawerOpen || initialHandledRef.current) return;
    // 在严格模式的试挂载清理之后再消费入口，避免丢弃唯一一次加载结果。
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      initialHandledRef.current = true;
      void loadList();
      if (initialReviewCode) void openReviewByCode(initialReviewCode);
    });
    return () => {
      active = false;
    };
  }, [drawerOpen, initialReviewCode, loadList, openReviewByCode]);

  const canAnnotate =
    drawerOpen &&
    displayMode === "frame" &&
    (mode.kind === "new" || (mode.kind === "detail" && !mode.review.locked));

  const draftStorageKey = useMemo(() => {
    if (mode.kind === "detail" && !mode.review.locked) {
      return draftKeyForDetail(revisionId, mode.review.code);
    }
    if (mode.kind === "new") {
      return draftKeyForNew(revisionId, mode.config.title);
    }
    return null;
  }, [mode, revisionId]);

  const dirtyEdit =
    mode.kind === "detail" &&
    editingItemId !== null &&
    mode.review.items.find((item) => item.id === editingItemId)?.body !==
      editBody;
  const dirtyReply = Boolean(reply?.body.trim());
  const editorKey =
    mode.kind === "detail"
      ? draftKeyForDetail(revisionId, mode.review.code) + ":editors"
      : null;
  useEffect(() => {
    if (!editorKey) return;
    if (!dirtyEdit && !dirtyReply) return removeStoredDraft(editorKey);
    try {
      sessionStorage.setItem(
        editorKey,
        JSON.stringify({
          edit: dirtyEdit ? { itemId: editingItemId, body: editBody } : null,
          reply: dirtyReply ? reply : null,
        }),
      );
    } catch {
      /* 不影响提交或离开保护。 */
    }
  }, [editorKey, dirtyEdit, dirtyReply, editingItemId, editBody, reply]);
  const hasUnsavedDraft =
    drawerOpen &&
    (dirtyEdit ||
      dirtyReply ||
      ((mode.kind === "new" ||
        (mode.kind === "detail" && !mode.review.locked)) &&
        (draftBody.trim().length > 0 ||
          (draftAnchor !== null &&
            !(
              displayMode === "bare" && draftAnchor.anchorType === "document"
            )))));

  // 草稿变更实时暂存至 sessionStorage（进入审阅时已在切换回调中同步恢复），保存或放弃时清除。
  useEffect(() => {
    if (!draftStorageKey) return;
    const anchorToStore =
      displayMode === "bare" &&
      draftAnchor?.anchorType === "document" &&
      draftBody.trim().length === 0
        ? null
        : draftAnchor;
    writeStoredDraft(draftStorageKey, anchorToStore, draftBody);
  }, [displayMode, draftAnchor, draftBody, draftStorageKey]);

  // 存在未保存批注草稿时阻止误关或误刷页面导致丢失。
  useEffect(() => {
    if (!hasUnsavedDraft) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedDraft]);

  const visibleItems = useMemo(
    () =>
      inQueue
        ? selectReviewItems(
            queue.flatMap((r) =>
              selectReviewItems(
                r.items,
                {
                  ...initialQuery(true),
                  text: r.title
                    .toLowerCase()
                    .includes(queueSearch.trim().toLowerCase())
                    ? ""
                    : queueSearch,
                },
                "open",
                0,
              ),
            ),
            { ...initialQuery(true), section: queueSection },
            "open",
            0,
          )
        : mode.kind === "detail"
          ? selectReviewItems(
              mode.review.items,
              query,
              statusFilter,
              mode.review.reportVersionNumber,
            )
          : [],
    [mode, query, statusFilter, inQueue, queue, queueSection, queueSearch],
  );

  const chapterCounts = useMemo(() => {
    const counts: number[] = [];
    const entries =
      mode.kind === "detail"
        ? mode.review.items
        : inQueue
          ? queue.flatMap((r) => r.items)
          : [];
    for (const note of entries) {
      if (note.resolution !== "open" || note.anchorType === "document")
        continue;
      const target =
        note.anchorType === "annotation_shape"
          ? (note.anchorPayload as AnnotationShapePayload).container
          : note.anchorPayload;
      if (
        target &&
        "sectionIndex" in target &&
        typeof target.sectionIndex === "number" &&
        target.sectionIndex >= 0 &&
        target.sectionIndex < sections.length
      )
        counts[target.sectionIndex] = (counts[target.sectionIndex] ?? 0) + 1;
    }
    return counts;
  }, [sections, mode, inQueue, queue]);
  const overlayItems: ReviewOverlayItem[] = useMemo(() => {
    return visibleItems.map((item) => {
      const previewText = item.body.trim()
        ? item.body.trim().slice(0, 48)
        : item.anchorType === "annotation_shape"
          ? describeShapesLabel(
              (item.anchorPayload as AnnotationShapePayload).shapes ?? [],
            )
          : "批注";
      return {
        id: item.id,
        pinNumber: item.pinNumber,
        badgeText: String(item.pinNumber),
        anchorType: item.anchorType,
        anchorPayload: item.anchorPayload,
        resolved: item.resolution !== "open",
        preview: previewText,
        authorName: item.createdByName,
        replyCount: item.replies.length,
        color: reviewMarkColor(item),
      };
    });
  }, [visibleItems]);

  // 写入期间若切换筛选、关闭侧栏或开始编辑，不再自动跳转。
  const advanceContext = useRef<ReviewItemView[] | null>(null);
  useEffect(() => {
    advanceContext.current =
      continuous &&
      drawerOpen &&
      !editingItemId &&
      !reply &&
      !draftAnchor &&
      !reanchoringItemId
        ? visibleItems
        : null;
  }, [
    continuous,
    drawerOpen,
    editingItemId,
    reply,
    draftAnchor,
    reanchoringItemId,
    visibleItems,
  ]);

  // 默认定位列表首项，只有主动选中才允许改色、移动或删除图形。
  const selectedIndex = visibleItems.findIndex(
    (item) => item.id === activeItemId,
  );
  const currentIndex = visibleItems.length ? Math.max(0, selectedIndex) : -1;
  const currentItemId = visibleItems[currentIndex]?.id ?? null;
  const selectedItemId = selectedIndex >= 0 ? activeItemId : null;
  const unread = useReviewUnread(
    mode.kind === "detail" ? mode.review : null,
    isOwner,
    drawerVisible ? selectedItemId : null,
  );
  if (mode.kind === "detail" && activeItemId && selectedIndex < 0) {
    setActiveItemId(null);
    if (!draftAnchor) setSelectedShapeIndex(null);
  }

  // 删除当前选中的单个图形（多图形仅删选中那一笔，单图形草稿清空；已保存单图形批注不静默整条删除）
  const handleDeleteSelected = useCallback(() => {
    const curDraft = draftAnchorRef.current;
    if (curDraft) {
      if (
        curDraft.anchorType === "annotation_shape" &&
        curDraft.anchorPayload.shapes.length > 1
      ) {
        const shapes = curDraft.anchorPayload.shapes;
        const idx =
          selectedShapeIndexRef.current !== null &&
          selectedShapeIndexRef.current < shapes.length
            ? selectedShapeIndexRef.current
            : shapes.length - 1;
        const nextShapes = shapes.filter((_, i) => i !== idx);
        const next: ProposedReviewAnchor = {
          anchorType: "annotation_shape",
          anchorPayload: { ...curDraft.anchorPayload, shapes: nextShapes },
        };
        pushHistory({ kind: "draft", before: curDraft, after: next });
        setDraftAnchor(next);
        setSelectedShapeIndex(Math.min(idx, nextShapes.length - 1));
      } else {
        cancelDraftActionRef.current();
      }
      return;
    }

    const curMode = modeRef.current;
    if (
      !canAnnotate ||
      toolRef.current !== "pointer" ||
      curMode.kind !== "detail" ||
      !selectedItemId
    ) {
      return;
    }
    const existing = curMode.review.items.find((i) => i.id === selectedItemId);
    if (!existing || existing.anchorType !== "annotation_shape") return;
    const before = existing.anchorPayload as AnnotationShapePayload;
    if (before.shapes.length <= 1) return;
    const idx =
      selectedShapeIndexRef.current !== null &&
      selectedShapeIndexRef.current < before.shapes.length
        ? selectedShapeIndexRef.current
        : before.shapes.length - 1;
    const nextShapes = before.shapes.filter((_, i) => i !== idx);
    const after: AnnotationShapePayload = { ...before, shapes: nextShapes };
    pushHistory({
      kind: "item-anchor",
      reviewCode: curMode.review.code,
      itemId: existing.id,
      before,
      after,
    });
    applyItemAnchorLocal(existing.id, after);
    setSelectedShapeIndex(Math.min(idx, nextShapes.length - 1));
    void persistItemAnchor(curMode.review.code, existing.id, after, before);
  }, [
    applyItemAnchorLocal,
    canAnnotate,
    selectedItemId,
    persistItemAnchor,
    pushHistory,
  ]);

  const syncToolbarColorFromItem = useCallback(
    (itemId: string) => {
      if (toolRef.current !== "pointer" || draftAnchorRef.current) return;
      const curMode = modeRef.current;
      const list = curMode.kind === "detail" ? curMode.review.items : [];
      const hit = list.find((i) => i.id === itemId);
      if (
        hit?.resolution === "open" &&
        (hit.anchorType === "annotation_shape" ||
          hit.anchorType === "text_quote")
      ) {
        const c = (hit.anchorPayload as { color?: ReviewMarkColor }).color;
        if (c) setColor(c);
      }
    },
    [setColor],
  );

  const stepVisibleItem = useCallback(
    (delta: -1 | 1) => {
      const count = visibleItems.length;
      if (count < 2) return;
      const target = visibleItems[(currentIndex + delta + count) % count];
      setActiveItemId(target.id);
      setSelectedShapeIndex(null);
      syncToolbarColorFromItem(target.id);
      if (target.anchorType !== "document") {
        channelRef.current?.send({ type: "focus-item", itemId: target.id });
      }
    },
    [currentIndex, visibleItems, syncToolbarColorFromItem],
  );

  const handleShortcut = useCallback(
    (action: ReviewShortcutAction) => {
      if (pendingExit !== null) return;
      if (action === "prev-item") {
        stepVisibleItem(-1);
        return;
      }
      if (action === "next-item") {
        stepVisibleItem(1);
        return;
      }
      if (action === "toggle-collapse") {
        if (
          modeRef.current.kind === "detail" ||
          modeRef.current.kind === "new"
        ) {
          setDrawerCollapsed((c) => !c);
        }
        return;
      }
      if (!canAnnotate) return;
      switch (action) {
        case "undo":
          handleUndo();
          return;
        case "redo":
          handleRedo();
          return;
        case "delete-selected":
          handleDeleteSelected();
          return;
        case "cancel":
          if (reanchoringItemIdRef.current) {
            setReanchoringItemId(null);
          }
          setTool("pointer");
          return;
        case "nudge:up":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: 0,
            dyPx: -1,
          });
          return;
        case "nudge:down":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: 0,
            dyPx: 1,
          });
          return;
        case "nudge:left":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: -1,
            dyPx: 0,
          });
          return;
        case "nudge:right":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: 1,
            dyPx: 0,
          });
          return;
        case "nudge:up-lg":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: 0,
            dyPx: -10,
          });
          return;
        case "nudge:down-lg":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: 0,
            dyPx: 10,
          });
          return;
        case "nudge:left-lg":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: -10,
            dyPx: 0,
          });
          return;
        case "nudge:right-lg":
          channelRef.current?.send({
            type: "nudge-selected",
            dxPx: 10,
            dyPx: 0,
          });
          return;
        case "tool:pointer":
          setTool("pointer");
          return;
        case "tool:rect":
          setTool("rect");
          return;
        case "tool:ellipse":
          setTool("ellipse");
          return;
        case "tool:arrow":
          setTool("arrow");
          return;
        case "tool:freehand":
          setTool("freehand");
          return;
        case "tool:pin":
          setTool("pin");
          return;
      }
    },
    [
      canAnnotate,
      setTool,
      handleDeleteSelected,
      handleRedo,
      handleUndo,
      pendingExit,
      stepVisibleItem,
    ],
  );

  // 快捷键切换绘图工具、撤销/重做、删图、巡检（[ / ]）、收折侧栏（\）与方向键微调（输入框或弹窗打开时不拦截）
  useEffect(() => {
    if (!drawerOpen || (mode.kind !== "detail" && mode.kind !== "new")) return;
    function onKeyDown(e: KeyboardEvent) {
      const el = document.activeElement;
      if (e.defaultPrevented || el?.closest('[role="menu"],[role="listbox"]'))
        return;
      const inInput =
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          (el as HTMLElement).isContentEditable ||
          Boolean(el.closest('[role="dialog"]')));
      if (inInput) return;

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "[") {
          e.preventDefault();
          handleShortcut("prev-item");
          return;
        }
        if (e.key === "]") {
          e.preventDefault();
          handleShortcut("next-item");
          return;
        }
        if (e.key === "\\") {
          e.preventDefault();
          handleShortcut("toggle-collapse");
          return;
        }
      }
      if (!canAnnotate) return;

      if (
        (e.code === "Space" || e.key === " ") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        toolRef.current !== "pointer"
      ) {
        e.preventDefault();
        if (!spacePanRef.current) {
          spacePanRef.current = true;
          channelRef.current?.send({ type: "set-space-pan", active: true });
        }
        return;
      }

      if (e.code === "KeyH" && !e.altKey && !e.metaKey && !e.ctrlKey) {
        channelRef.current?.send({ type: "peek-original", active: true });
        return;
      }
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === "z") {
        e.preventDefault();
        handleShortcut(e.shiftKey ? "redo" : "undo");
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === "y") {
        e.preventDefault();
        handleShortcut("redo");
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (key === "escape") {
        handleShortcut("cancel");
        return;
      }
      if (key === "backspace" || key === "delete") {
        e.preventDefault();
        handleShortcut("delete-selected");
        return;
      }
      const arrowMap: Record<string, "up" | "down" | "left" | "right"> = {
        arrowup: "up",
        arrowdown: "down",
        arrowleft: "left",
        arrowright: "right",
      };
      const dir = arrowMap[key];
      if (dir) {
        const hasEditableShape =
          draftAnchorRef.current?.anchorType === "annotation_shape" ||
          (toolRef.current === "pointer" &&
            Boolean(selectedItemId) &&
            overlayItems.some(
              (i) =>
                i.id === selectedItemId && i.anchorType === "annotation_shape",
            ));
        if (hasEditableShape) {
          e.preventDefault();
          handleShortcut(
            `nudge:${dir}${e.shiftKey ? "-lg" : ""}` as ReviewShortcutAction,
          );
          return;
        }
      }
      if (key === "v") handleShortcut("tool:pointer");
      else if (key === "r") handleShortcut("tool:rect");
      else if (key === "o") handleShortcut("tool:ellipse");
      else if (key === "a") handleShortcut("tool:arrow");
      else if (key === "p") handleShortcut("tool:freehand");
      else if (key === "m") handleShortcut("tool:pin");
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "KeyH")
        channelRef.current?.send({ type: "peek-original", active: false });
      if (spacePanRef.current && (e.code === "Space" || e.key === " ")) {
        spacePanRef.current = false;
        channelRef.current?.send({ type: "set-space-pan", active: false });
      }
    }
    function onWindowBlur() {
      channelRef.current?.send({ type: "peek-original", active: false });
      if (spacePanRef.current) {
        spacePanRef.current = false;
        channelRef.current?.send({ type: "set-space-pan", active: false });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [
    canAnnotate,
    drawerOpen,
    selectedItemId,
    handleShortcut,
    mode.kind,
    overlayItems,
  ]);

  useEffect(() => {
    if (!drawerVisible) return;
    const rail = railRef.current;
    const body = rail?.querySelector<HTMLElement>(".review-drawer-body");
    if (rail && body) return bindScrollBoundary(rail, body);
  }, [drawerVisible, mode.kind, inQueue]);

  const syncVisibleArea = useCallback(() => {
    const pane = canvasPaneRef.current;
    if (!pane || !isFloatingDrawer) return;
    channelRef.current?.send({
      type: "visible-area",
      left: pane.scrollLeft,
      width: pane.clientWidth - (railRef.current?.offsetWidth ?? 0),
    });
  }, [isFloatingDrawer]);

  useEffect(() => {
    const pane = canvasPaneRef.current;
    if (!pane || !isFloatingDrawer) return;
    const observer = new ResizeObserver(syncVisibleArea);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [isFloatingDrawer, syncVisibleArea]);

  const syncIframeState = useCallback(() => {
    syncVisibleArea();
    const overlayEnabled =
      drawerOpen && (inQueue || mode.kind === "detail" || mode.kind === "new");
    channelRef.current?.send({
      type: "sync-state",
      enabled: overlayEnabled,
      canAnnotate,
      showMarks: inQueue || showMarks,
      currentOnly: inQueue,
      floatingDrawer: isFloatingDrawer,
      drawerCollapsed,
      tool: canAnnotate ? tool : "pointer",
      color,
      currentItemId,
      activeItemId: selectedItemId,
      hoveredItemId,
      selectedShapeIndex,
      items: overlayItems,
      draftAnchor: canAnnotate ? draftAnchor : null,
      draftBody: canAnnotate ? draftBody : "",
      submittingDraft: submittingItem,
    });
  }, [
    inQueue,
    canAnnotate,
    color,
    draftAnchor,
    draftBody,
    drawerCollapsed,
    drawerOpen,
    currentItemId,
    selectedItemId,
    hoveredItemId,
    isFloatingDrawer,
    syncVisibleArea,
    mode.kind,
    overlayItems,
    selectedShapeIndex,
    showMarks,
    submittingItem,
    tool,
  ]);

  useEffect(() => {
    syncIframeState();
  }, [syncIframeState]);

  const startEdit = useCallback(
    (item: ReviewItemView) => {
      if (editingItemId === item.id) return;
      if (dirtyEdit) {
        toast.info("请先保存或取消正在编辑的批注");
        return;
      }
      setEditingItemId(item.id);
      setEditBody(item.body);
    },
    [dirtyEdit, editingItemId],
  );

  const offerUndo = useCallback(
    (code: string, item: ReviewItemView, previous?: ReviewResolution) => {
      showReviewUndo(
        previous
          ? item.resolution === "resolved"
            ? "已解决"
            : "暂不调整"
          : "已重新标定",
        async () => {
          const result = await patchReviewItem(
            reviewAccessToken,
            code,
            item.id,
            {
              expectedUpdate: item.updatedAt,
              ...(previous ? { resolution: previous } : { undoReanchor: true }),
            },
          );
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          const restored = result.data.item;
          setQueue(
            (all) =>
              all?.map((r) =>
                r.code === code
                  ? {
                      ...r,
                      items: r.items.map((i) =>
                        i.id === item.id ? restored : i,
                      ),
                    }
                  : r,
              ) ?? null,
          );
          if (
            modeRef.current.kind === "detail" &&
            modeRef.current.review.code === code
          ) {
            setMode((cur) =>
              cur.kind !== "detail" || cur.review.code !== code
                ? cur
                : withItems(
                    cur.review,
                    cur.review.items.map((i) =>
                      i.id === item.id ? restored : i,
                    ),
                  ),
            );
            setActiveItemId(item.id);
            markSeen(code, restored.updatedAt);
          }
          void loadList({ silent: true });
        },
      );
    },
    [reviewAccessToken, markSeen, loadList],
  );

  // 接收 iframe 上行安全事件（绘制提议、拖拽移动/缩放更新、选中批注/图形、快捷键转发、章节与重定位状态）
  const handleIframeEvent = useCallback(
    (event: ReviewIframeEvent) => {
      switch (event.type) {
        case "reading-position":
          if (event.jumped)
            returnLeft.current.push(canvasPaneRef.current?.scrollLeft ?? 0);
          if (returnLeft.current.length > event.depth)
            returnLeft.current.splice(
              0,
              returnLeft.current.length - event.depth,
            );
          setSectionIndex(event.position.sectionIndex);
          setCanReturn(event.depth > 0);
          readingRef.current?.receive(event);
          break;
        case "chapter-key":
        case "find-page":
        case "talk-step":
        case "source-missing":
        case "preflight-result":
        case "find-result":
        case "open-find":
        case "close-find":
        case "reading-enter":
        case "reading-dismiss":
        case "present-pointer":
        case "present-scroll":
        case "focus-target":
        case "presentation-cards":
        case "present-key":
          readingRef.current?.receive(event);
          break;
        case "ready":
          iframeReadyRef.current = true;
          syncIframeState();
          if (modeRef.current.kind === "detail") {
            applyPendingDeepLink(modeRef.current.review);
          }
          break;
        case "sections":
          setSections(event.sections);
          break;
        case "draft-body-change":
          draftBodyRef.current = event.body;
          setDraftBody(event.body);
          break;
        case "submit-draft":
          if (typeof event.body === "string") {
            draftBodyRef.current = event.body;
            setDraftBody(event.body);
          }
          submitDraftActionRef.current(event.body);
          break;
        case "cancel-draft":
          cancelDraftActionRef.current();
          break;
        case "cancel-tool":
          setTool("pointer");
          break;
        case "shortcut":
          handleShortcut(event.action);
          break;
        case "pan-x": {
          const pane = canvasPaneRef.current;
          if (pane) pane.scrollLeft += event.deltaX;
          break;
        }
        case "reveal-x": {
          const pane = canvasPaneRef.current;
          if (pane) {
            const visibleW = Math.max(
              240,
              pane.clientWidth - (railRef.current?.offsetWidth ?? 0),
            );
            const targetLeft = Math.max(0, event.x - visibleW * 0.5);
            pane.scrollTo({
              left: targetLeft,
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "instant"
                : "smooth",
            });
          }
          break;
        }
        case "select-item":
          setDrawerCollapsed(false);
          setActiveItemId(event.itemId);
          setSelectedShapeIndex(null);
          syncToolbarColorFromItem(event.itemId);
          break;
        case "hover-item":
          setHoveredItemId(event.itemId);
          break;
        case "edit-item": {
          const curMode = modeRef.current;
          if (!canAnnotate || curMode.kind !== "detail") return;
          const hit = curMode.review.items.find((i) => i.id === event.itemId);
          if (!hit) return;
          setDrawerCollapsed(false);
          setActiveItemId(hit.id);
          startEdit(hit);
          break;
        }
        case "select-shape":
          setSelectedShapeIndex(event.shapeIndex);
          if (event.targetKind === "item" && event.itemId) {
            setActiveItemId(event.itemId);
            syncToolbarColorFromItem(event.itemId);
          }
          break;
        case "anchor-status":
          setOrphanedIds(new Set(event.orphanedIds));
          break;
        case "propose-anchor": {
          if (!canAnnotate) return;
          const incoming = event.anchor;
          // 处于「重新标定」态时直接更新目标批注的新锚点并同步为当前版本
          const targetReanchorId = reanchoringItemIdRef.current;
          if (targetReanchorId && modeRef.current.kind === "detail") {
            setDrawerCollapsed(false);
            const reviewCode = modeRef.current.review.code;
            setReanchoringItemId(null);
            setTool("pointer");
            void patchReviewItem(
              reviewAccessToken,
              reviewCode,
              targetReanchorId,
              {
                anchorType: incoming.anchorType,
                anchorPayload: incoming.anchorPayload,
                reanchor: true,
                expectedUpdate: modeRef.current.review.items.find(
                  (i) => i.id === targetReanchorId,
                )?.updatedAt,
              },
            ).then((res) => {
              if (!res.ok) {
                toast.error(res.error);
                return;
              }
              const updated = res.data.item;
              offerUndo(reviewCode, updated);
              if (
                modeRef.current.kind !== "detail" ||
                modeRef.current.review.code !== reviewCode
              )
                return;
              markSeen(reviewCode, updated.updatedAt);
              setMode((cur) => {
                if (cur.kind !== "detail") return cur;
                return {
                  kind: "detail",
                  review: {
                    ...cur.review,
                    items: cur.review.items.map((i) =>
                      i.id === targetReanchorId ? updated : i,
                    ),
                  },
                };
              });
              setActiveItemId(updated.id);
              setOrphanedIds((prev) => {
                const next = new Set(prev);
                next.delete(updated.id);
                return next;
              });
            });
            return;
          }
          const prev = draftAnchorRef.current;
          let next: ProposedReviewAnchor = incoming;
          if (
            prev &&
            prev.anchorType === "annotation_shape" &&
            incoming.anchorType === "annotation_shape" &&
            sameContainer(
              prev.anchorPayload.container,
              incoming.anchorPayload.container,
            ) &&
            prev.anchorPayload.shapes.length < 12
          ) {
            const mergedContainer = {
              ...prev.anchorPayload.container,
              ...(incoming.anchorPayload.container.cameraView
                ? {
                    cameraView: incoming.anchorPayload.container.cameraView,
                    viewerId: incoming.anchorPayload.container.viewerId,
                    viewerIndex: incoming.anchorPayload.container.viewerIndex,
                    cameraMode: incoming.anchorPayload.container.cameraMode,
                  }
                : {}),
              ...(incoming.anchorPayload.container.pageNumber
                ? {
                    pageNumber: incoming.anchorPayload.container.pageNumber,
                    pagerIndex: incoming.anchorPayload.container.pagerIndex,
                  }
                : {}),
              ...(prev.anchorPayload.container.nearbyText
                ? {}
                : incoming.anchorPayload.container.nearbyText
                  ? { nearbyText: incoming.anchorPayload.container.nearbyText }
                  : {}),
            };
            next = {
              anchorType: "annotation_shape",
              anchorPayload: {
                ...prev.anchorPayload,
                container: mergedContainer,
                color: incoming.anchorPayload.color,
                shapes: [
                  ...prev.anchorPayload.shapes,
                  ...incoming.anchorPayload.shapes,
                ].slice(0, 12),
              },
            };
          }
          pushHistory({ kind: "draft", before: prev, after: next });
          setDraftAnchor(next);
          setSelectedShapeIndex(
            next.anchorType === "annotation_shape"
              ? next.anchorPayload.shapes.length - 1
              : null,
          );
          // 保持当前绘图工具激活，像成熟截图工具一样连续画图，按 V 或 Esc 切回浏览。
          break;
        }
        case "update-draft-anchor": {
          if (!canAnnotate) return;
          const prev = draftAnchorRef.current;
          pushHistory({ kind: "draft", before: prev, after: event.anchor });
          setDraftAnchor(event.anchor);
          break;
        }
        case "update-item-anchor": {
          const curMode = modeRef.current;
          if (!canAnnotate || curMode.kind !== "detail") return;
          const existing = curMode.review.items.find(
            (i) => i.id === event.itemId,
          );
          if (!existing || existing.anchorType !== "annotation_shape") return;
          const before = existing.anchorPayload as AnnotationShapePayload;
          const after = event.anchorPayload;
          pushHistory({
            kind: "item-anchor",
            reviewCode: curMode.review.code,
            itemId: event.itemId,
            before,
            after,
          });
          applyItemAnchorLocal(event.itemId, after);
          void persistItemAnchor(
            curMode.review.code,
            event.itemId,
            after,
            before,
          );
          break;
        }
      }
    },
    [
      applyItemAnchorLocal,
      applyPendingDeepLink,
      canAnnotate,
      handleShortcut,
      markSeen,
      persistItemAnchor,
      pushHistory,
      reviewAccessToken,
      syncIframeState,
      offerUndo,
      startEdit,
      syncToolbarColorFromItem,
    ],
  );

  function executeExit(action: PendingExitAction) {
    if (modeRef.current.kind === "detail") {
      markSeen(modeRef.current.review.code, modeRef.current.review.updatedAt);
    }
    removeStoredDraft(editorKey);
    removeStoredDraft(draftStorageKey);
    setDraftAnchor(null);
    setDraftBody("");
    setSelectedShapeIndex(null);
    setHoveredItemId(null);
    setEditingItemId(null);
    setReply(null);
    setReanchoringItemId(null);
    setDrawerCollapsed(false);
    clearHistory();
    setTool("pointer");
    setPendingExit(null);
    // 从汇总临时打开的记录在返回时合并最新回复、解决状态和删除结果。
    const origin = queueOrigin;
    const leaving = modeRef.current;
    if (action === "back-to-list" && origin && leaving.kind === "detail") {
      setQueue(
        (all) =>
          all?.map((r) =>
            r.code === leaving.review.code ? leaving.review : r,
          ) ?? null,
      );
    } else {
      setQueue(null);
      setQueueOrigin(null);
    }
    queueGeneration.current++;
    if (action === "close-drawer") {
      if (modeRef.current.kind === "new") setMode({ kind: "list" });
      setDrawerOpen(false);
    } else {
      setMode({ kind: "list" });
      setActiveItemId(origin?.id ?? null);
      syncUrlReviewParam(null);
      void loadList({ silent: true });
    }
  }

  function requestCloseDrawer() {
    if (submittingItem) return;
    detailRequest.current++;
    if (hasUnsavedDraft) {
      setPendingExit("close-drawer");
      return;
    }
    executeExit("close-drawer");
  }

  function requestBackToList() {
    if (submittingItem) return;
    if (hasUnsavedDraft) {
      setPendingExit("back-to-list");
      return;
    }
    executeExit("back-to-list");
  }

  function handleToggleDrawer() {
    if (drawerOpen) {
      requestCloseDrawer();
      return;
    }
    if (!initialHandledRef.current) setListLoading(true);
    setDrawerOpen(true);
    if (initialHandledRef.current && mode.kind === "list") {
      void loadList({ silent: reviews.length > 0 });
    }
  }

  function handleSelectItem(item: ReviewItemView) {
    setActiveItemId(item.id);
    setSelectedShapeIndex(null);
    syncToolbarColorFromItem(item.id);
    if (item.anchorType !== "document") {
      if (narrow) {
        setDrawerCollapsed(true);
        window.requestAnimationFrame(() =>
          channelRef.current?.send({ type: "focus-item", itemId: item.id }),
        );
        return;
      }
      channelRef.current?.send({ type: "focus-item", itemId: item.id });
    }
  }

  async function handleSubmitDraft(input: {
    anchor: ProposedReviewAnchor;
    category: ReviewCategory;
    body: string;
  }): Promise<string | null> {
    if (submittingItem) return null;
    setSubmittingItem(true);
    try {
      if (mode.kind === "new") {
        const res = await postCreateReview(reviewAccessToken, {
          title: mode.config.title,
          passcode: mode.config.passcode || undefined,
          ownerOnly: mode.config.ownerOnly,
          initialItem: input,
        });
        if (!res.ok) return res.error;
        const created = res.data.review;
        removeStoredDraft(draftStorageKey);
        markSeen(created.code, created.updatedAt);
        setMode({ kind: "detail", review: created });
        syncUrlReviewParam(created.code);
        setDraftAnchor(null);
        setDraftBody("");
        setSelectedShapeIndex(null);
        clearHistory();
        setActiveItemId(created.items[0]?.id ?? null);
        void loadList({ silent: true });
        return null;
      }
      if (mode.kind === "detail") {
        const res = await postCreateReviewItem(
          reviewAccessToken,
          mode.review.code,
          input,
        );
        if (!res.ok) return res.error;
        const nextItem = res.data.item;
        removeStoredDraft(draftStorageKey);
        markSeen(mode.review.code, nextItem.createdAt);
        setMode((cur) => {
          if (cur.kind !== "detail" || cur.review.code !== mode.review.code)
            return cur;
          const items = [...cur.review.items, nextItem];
          return withItems(
            { ...cur.review, updatedAt: nextItem.createdAt },
            items,
          );
        });
        setDraftAnchor(null);
        setDraftBody("");
        setSelectedShapeIndex(null);
        clearHistory();
        setQuery((prev) => ({ ...initialQuery(isOwner), order: prev.order }));
        if (statusFilter !== "all") setStatusFilter("open");
        setActiveItemId(nextItem.id);
        void loadList({ silent: true });
        return null;
      }
      return null;
    } finally {
      setSubmittingItem(false);
    }
  }

  async function handleUpdateItem(
    reviewCode: string,
    itemId: string,
    payload: {
      body?: string;
      category?: ReviewCategory;
      resolution?: ReviewResolution;
    },
  ): Promise<string | null> {
    if (
      payload.resolution &&
      (itemId === editingItemId || (dirtyReply && reply?.itemId === itemId))
    ) {
      return "请先保存或取消正在编辑的内容";
    }
    const original =
      mode.kind === "detail"
        ? mode.review.items.find((i) => i.id === itemId)
        : inQueue
          ? visibleItems.find((i) => i.id === itemId)
          : null;
    const startIndex = visibleItems.findIndex((item) => item.id === itemId);
    const advance =
      original?.resolution === "open" &&
      payload.resolution &&
      payload.resolution !== "open" &&
      startIndex >= 0 &&
      advanceContext.current === visibleItems;
    const nextOpenTarget = advance
      ? [
          ...visibleItems.slice(startIndex + 1),
          ...visibleItems.slice(0, startIndex),
        ].find((item) => item.resolution === "open")
      : null;

    const res = await patchReviewItem(reviewAccessToken, reviewCode, itemId, {
      ...payload,
      expectedUpdate: original?.updatedAt,
    });
    if (!res.ok) return res.error;
    const updated = res.data.item;
    if (inQueue) {
      setQueue(
        (all) =>
          all?.map((r) =>
            r.code === reviewCode
              ? {
                  ...r,
                  items: r.items.map((i) => (i.id === itemId ? updated : i)),
                }
              : r,
          ) ?? null,
      );
      if (original) offerUndo(reviewCode, updated, original.resolution);
      if (nextOpenTarget && advanceContext.current === visibleItems)
        handleSelectItem(nextOpenTarget);
      if (queueSection && visibleItems.length === 1) setQueueSection("");
      void loadList({ silent: true });
      return null;
    }
    if (original && payload.resolution && payload.resolution !== "open") {
      offerUndo(reviewCode, updated, original.resolution);
    }
    if (
      modeRef.current.kind !== "detail" ||
      modeRef.current.review.code !== reviewCode
    )
      return null;
    markSeen(reviewCode, updated.updatedAt);
    setMode((cur) => {
      if (cur.kind !== "detail") return cur;
      const items = cur.review.items.map((i) =>
        i.id === itemId ? updated : i,
      );
      return withItems(cur.review, items);
    });
    if (nextOpenTarget && advanceContext.current === visibleItems) {
      handleSelectItem(nextOpenTarget);
    }
    void loadList({ silent: true });
    return null;
  }

  function handleScheduleDeleteItem(reviewCode: string, item: ReviewItemView) {
    if (pendingDeletesRef.current.has(item.id)) return;
    if (
      item.id === editingItemId ||
      (item.id === reply?.itemId && dirtyReply)
    ) {
      toast.info("请先保存或取消该批注下的编辑");
      return;
    }
    if (activeItemId === item.id) setActiveItemId(null);
    setPendingDeletes((prev) => [...prev, item]);
    const dismiss = showReviewUndo(
      `已删除批注 #${item.pinNumber}`,
      () => {
        if (!pendingDeletesRef.current.delete(item.id)) return;
        setPendingDeletes((prev) => prev.filter((p) => p.id !== item.id));
      },
      () => void commitPendingDelete(item.id),
    );
    pendingDeletesRef.current.set(item.id, { reviewCode, dismiss });
  }

  async function handleDeleteItem(
    reviewCode: string,
    itemId: string,
  ): Promise<string | null> {
    if (itemId === editingItemId || (dirtyReply && reply?.itemId === itemId))
      return "请先保存或取消正在编辑的内容";
    const res = await requestDeleteReviewItem(
      reviewAccessToken,
      reviewCode,
      itemId,
    );
    if (!res.ok) return res.error;
    setMode((cur) => {
      if (cur.kind !== "detail") return cur;
      const items = cur.review.items.filter((i) => i.id !== itemId);
      return withItems(cur.review, items);
    });
    if (activeItemId === itemId) setActiveItemId(null);
    void loadList({ silent: true });
    return null;
  }

  async function handleCreateReply(
    reviewCode: string,
    itemId: string,
    body: string,
  ): Promise<string | null> {
    const res = await postCreateReviewReply(
      reviewAccessToken,
      reviewCode,
      itemId,
      {
        body,
      },
    );
    if (!res.ok) return res.error;
    const reply = res.data.reply;
    markSeen(reviewCode, reply.createdAt);
    setMode((cur) => {
      if (cur.kind !== "detail") return cur;
      return {
        kind: "detail",
        review: {
          ...cur.review,
          items: cur.review.items.map((i) =>
            i.id === itemId ? { ...i, replies: [...i.replies, reply] } : i,
          ),
        },
      };
    });
    return null;
  }

  async function handleDeleteReply(
    reviewCode: string,
    itemId: string,
    replyId: string,
  ): Promise<string | null> {
    const res = await requestDeleteReviewReply(
      reviewAccessToken,
      reviewCode,
      itemId,
      replyId,
    );
    if (!res.ok) return res.error;
    setMode((cur) => {
      if (cur.kind !== "detail") return cur;
      return {
        kind: "detail",
        review: {
          ...cur.review,
          items: cur.review.items.map((i) =>
            i.id === itemId
              ? { ...i, replies: i.replies.filter((r) => r.id !== replyId) }
              : i,
          ),
        },
      };
    });
    return null;
  }

  async function handleUpdateReviewMeta(payload: {
    title?: string;
    summary?: string;
    verdict?: ReviewVerdict;
    passcode?: string | null;
    locked?: boolean;
    ownerOnly?: boolean;
  }): Promise<string | null> {
    if (mode.kind !== "detail") return null;
    if (payload.locked && hasUnsavedDraft)
      return "请先保存批注或发送回复，再归档审阅";
    const res = await patchReviewMeta(
      reviewAccessToken,
      mode.review.code,
      payload,
    );
    if (!res.ok) return res.error;
    setMode((cur) =>
      cur.kind === "detail" && cur.review.code === mode.review.code
        ? { kind: "detail", review: res.data.review }
        : cur,
    );
    void loadList({ silent: true });
    return null;
  }

  async function handleDeleteReview(): Promise<string | null> {
    if (mode.kind !== "detail") return null;
    if (hasUnsavedDraft) return "请先保存或放弃未提交的内容";
    const res = await requestDeleteReview(reviewAccessToken, mode.review.code);
    if (!res.ok) return res.error;
    for (const [id, pending] of pendingDeletesRef.current) {
      if (pending.reviewCode !== mode.review.code) continue;
      pending.dismiss();
      pendingDeletesRef.current.delete(id);
    }
    setPendingDeletes((prev) =>
      prev.filter((item) => item.reviewId !== mode.review.id),
    );
    setReply(null);
    setEditingItemId(null);
    removeStoredDraft(draftStorageKey);
    setQueue((all) => all?.filter((r) => r.code !== mode.review.code) ?? null);
    setMode({ kind: "list" });
    setDraftAnchor(null);
    setDraftBody("");
    setSelectedShapeIndex(null);
    clearHistory();
    setActiveItemId(null);
    syncUrlReviewParam(null);
    void loadList({ silent: true });
    return null;
  }

  const useInlineCanvasComposer =
    displayMode === "frame" &&
    draftAnchor !== null &&
    (draftAnchor.anchorType === "annotation_shape" ||
      draftAnchor.anchorType === "text_quote");

  useEffect(() => {
    submitDraftActionRef.current = (bodyOverride?: string) => {
      const anchor = draftAnchorRef.current;
      if (!anchor || submittingItemRef.current) return;
      const body = (bodyOverride ?? draftBodyRef.current).trim();
      if (anchor.anchorType !== "annotation_shape" && body.length === 0) {
        return;
      }
      void handleSubmitDraft({
        anchor,
        category: "suggestion",
        body,
      }).then((err) => {
        if (err) {
          toast.error(err);
          return;
        }
        if (statusFilterRef.current === "resolved") {
          setStatusFilter("open");
        }
      });
    };
    cancelDraftActionRef.current = () => {
      const anchor = draftAnchorRef.current;
      if (anchor) {
        pushHistory({
          kind: "draft",
          before: anchor,
          after: null,
          cancelledBody: draftBodyRef.current,
        });
      }
      setDraftAnchor(null);
      setDraftBody("");
      setSelectedShapeIndex(null);
      removeStoredDraft(draftStorageKey);
    };
  });

  function sendReadingCommand(cmd: ReviewParentCommand) {
    if (
      cmd.type === "scroll-section" &&
      cmd.sectionIndex >= 0 &&
      cmd.sectionIndex < sections.length
    ) {
      setSectionIndex(cmd.sectionIndex);
    }
    if (cmd.type === "return-position" && canvasPaneRef.current) {
      canvasPaneRef.current.scrollTo({
        left: returnLeft.current.pop() ?? 0,
        behavior: "instant",
      });
    }
    channelRef.current?.send(cmd);
  }

  // 浏览记录时保留阅读工具。进入批注后由侧栏与标注栏接管导航。
  const readingMode =
    canAnnotate || (drawerVisible && (inQueue || mode.kind === "detail"))
      ? "review"
      : drawerVisible
        ? "browse"
        : "read";
  const toolbarVisible = canAnnotate && (!narrow || drawerCollapsed);
  const chapterMenu =
    displayMode === "frame" && (sections.length > 0 || canReturn) ? (
      <ReviewChapterMenu
        sections={sections}
        inToolbar={toolbarVisible}
        index={sectionIndex}
        counts={chapterCounts}
        canReturn={canReturn}
        send={sendReadingCommand}
      />
    ) : null;

  return (
    <div
      ref={workspaceRef}
      className="review-workspace"
      data-restoring={restoring || undefined}
    >
      {displayMode === "frame" && (
        <ReadingTools
          ref={readingRef}
          revisionId={revisionId}
          owner={isOwner}
          reports={projectReports}
          view={readingMode}
          sections={sections}
          index={sectionIndex}
          back={canReturn}
          skipResume={skipResume}
          reviewOpen={drawerOpen}
          onToggleReview={handleToggleDrawer}
          revealReading={revealReading}
          send={sendReadingCommand}
        />
      )}
      <div
        ref={canvasPaneRef}
        className="review-canvas-pane"
        onScroll={syncVisibleArea}
        data-docked={
          drawerVisible && !floating && displayMode === "frame"
            ? "true"
            : undefined
        }
        data-floating={isFloatingDrawer ? "true" : undefined}
        onWheel={(e) => {
          if (!isFloatingDrawer) return;
          if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            if (canvasPaneRef.current) {
              canvasPaneRef.current.scrollLeft += e.deltaY;
            }
          }
        }}
      >
        <main className="report-viewer-shell">
          {headerSlot}
          {frameMode !== "pending" && (
            <ReportFrame
              displayMode={displayMode}
              src={src}
              title={title}
              bridgeToken={bridgeToken}
              downloadUrl={downloadUrl}
              downloadTitle={downloadTitle}
              resumeOnLoad={frameMode === "resume"}
              onReviewEvent={handleIframeEvent}
              reviewChannelRef={channelRef}
            />
          )}
        </main>

        {/* 网页发布模式（bare）保持原文零注入，在右上角提供极轻审阅入口支持整篇批注 */}
        {displayMode === "bare" && !drawerOpen && (
          <button
            type="button"
            onClick={handleToggleDrawer}
            className="btn-light review-bare-trigger"
          >
            <IconMessageSquare className="h-4 w-4" />
            审阅
          </button>
        )}
      </div>

      {/* 底部居中悬浮截图式标注工具条：固定于左侧无遮挡可视区居中，收折侧栏时居中于全屏 */}
      {toolbarVisible && (
        <ReviewDrawingToolbar
          tool={tool}
          color={color}
          collapsed={drawerCollapsed}
          chapterMenu={chapterMenu}
          showMarks={showMarks}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          hasDraft={draftAnchor !== null}
          onToolChange={setTool}
          onToggleShowMarks={() => setShowMarks((s) => !s)}
          onExitReview={handleToggleDrawer}
          onColorChange={(nextColor) => {
            setColor(nextColor);
            storePref("color", nextColor);
            const curDraft = draftAnchorRef.current;
            if (curDraft) {
              if (
                curDraft.anchorType === "annotation_shape" ||
                curDraft.anchorType === "text_quote"
              ) {
                if (curDraft.anchorPayload.color === nextColor) return;
                const nextDraft: ProposedReviewAnchor =
                  curDraft.anchorType === "annotation_shape"
                    ? {
                        anchorType: "annotation_shape",
                        anchorPayload: {
                          ...curDraft.anchorPayload,
                          color: nextColor,
                        },
                      }
                    : {
                        anchorType: "text_quote",
                        anchorPayload: {
                          ...curDraft.anchorPayload,
                          color: nextColor,
                        },
                      };
                pushHistory({
                  kind: "draft",
                  before: curDraft,
                  after: nextDraft,
                });
                setDraftAnchor(nextDraft);
              }
              return;
            }
            // 选择模式下选中已保存批注时，换色即刻生效并持久化，支持 ⌘Z 撤销。
            if (
              tool === "pointer" &&
              mode.kind === "detail" &&
              selectedItemId
            ) {
              const existing = mode.review.items.find(
                (i) => i.id === selectedItemId,
              );
              if (
                existing?.resolution === "open" &&
                (existing.anchorType === "annotation_shape" ||
                  existing.anchorType === "text_quote")
              ) {
                const before = existing.anchorPayload as EditableItemPayload;
                if (before.color === nextColor) return;
                const after: EditableItemPayload = {
                  ...before,
                  color: nextColor,
                };
                pushHistory({
                  kind: "item-anchor",
                  reviewCode: mode.review.code,
                  itemId: existing.id,
                  before,
                  after,
                });
                applyItemAnchorLocal(existing.id, after);
                void persistItemAnchor(
                  mode.review.code,
                  existing.id,
                  after,
                  before,
                );
              }
            }
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onClearDraft={() => cancelDraftActionRef.current()}
          onAddSectionComment={() => {
            if (draftAnchor) {
              toast.info("请先保存或取消当前批注");
              return;
            }
            setDrawerCollapsed(false);
            setTool("pointer");
            const next: ProposedReviewAnchor =
              sections.length > 0
                ? {
                    anchorType: "section",
                    anchorPayload: {
                      sectionTitle: (sections[sectionIndex] ?? sections[0]!)
                        .sectionTitle,
                      sectionIndex: (sections[sectionIndex] ?? sections[0]!)
                        .sectionIndex,
                      elementId: (sections[sectionIndex] ?? sections[0]!)
                        .elementId,
                    },
                  }
                : { anchorType: "document", anchorPayload: {} };
            pushHistory({ kind: "draft", before: draftAnchor, after: next });
            setDraftAnchor(next);
          }}
        />
      )}

      {/* 收折侧栏时吸附于屏幕右边缘的极轻展开把手（‹ 方向自明，不遮挡顶栏与底栏） */}
      {drawerOpen && drawerCollapsed && (
        <button
          type="button"
          onClick={() => setDrawerCollapsed(false)}
          aria-label="展开审阅面板"
          data-collapsed="true"
          className="review-edge-handle"
        >
          <IconChevronLeft className="h-4 w-4" />
        </button>
      )}

      {/* 右侧圆角白卡审阅面板：宽屏并排停靠，窄屏切换为悬浮卡片覆盖右侧 */}
      {drawerVisible && (
        <div
          ref={railRef}
          className="review-drawer-rail"
          data-floating={isFloatingDrawer ? "true" : undefined}
        >
          {(mode.kind === "detail" || mode.kind === "new") && (
            <button
              type="button"
              onClick={() => setDrawerCollapsed(true)}
              aria-label="收折审阅面板"
              className="review-edge-handle"
            >
              <IconChevronRight className="h-4 w-4" />
            </button>
          )}
          <aside className="review-drawer" aria-label="汇报审阅面板">
            {inQueue && (
              <ReviewQueue
                chapterMenu={chapterMenu}
                reviews={queue}
                items={visibleItems}
                section={queueSection}
                search={queueSearch}
                setSearch={setQueueSearch}
                selectSection={setQueueSection}
                selected={currentItemId}
                select={handleSelectItem}
                initialTop={queueOrigin?.top}
                open={(code, id, top) => {
                  setQueueOrigin({ id, top });
                  pendingFocusItemIdRef.current = id;
                  void openReviewByCode(code);
                }}
                resolve={(code, id) =>
                  handleUpdateItem(code, id, { resolution: "resolved" })
                }
                close={requestCloseDrawer}
                back={requestBackToList}
                failed={queueFailed}
                retry={() => void openQueue(false)}
              />
            )}
            {mode.kind === "list" && !inQueue && (
              <ReviewListPanel
                onQueue={() => void openQueue()}
                reviews={reviews.map((review) => {
                  const pending = pendingDeletes.filter(
                    (p) => p.reviewId === review.id,
                  );
                  if (!pending.length) return review;
                  const open = pending.filter(
                    (p) => p.resolution === "open",
                  ).length;
                  return {
                    ...review,
                    itemCount: Math.max(0, review.itemCount - pending.length),
                    openCount: Math.max(0, review.openCount - open),
                    resolvedCount: Math.max(
                      0,
                      review.resolvedCount - pending.length + open,
                    ),
                  };
                })}
                seenMap={seenMap}
                loading={listLoading}
                error={listError}
                isOwner={isOwner}
                defaultReviewerName={defaultReviewerName}
                onReload={() => void loadList()}
                onSelectReview={(item) => void openReviewByCode(item.code)}
                onStartNewReview={(config) => {
                  applyRestoredDraft(
                    draftKeyForNew(revisionId, config.title),
                    displayMode === "bare"
                      ? { anchorType: "document", anchorPayload: {} }
                      : null,
                  );
                  setStatusFilter("open");
                  clearHistory();
                  setActiveItemId(null);
                  setTool(displayMode === "frame" ? "rect" : "pointer");
                  setQuery({
                    ...initialQuery(isOwner),
                    order: preferredOrder.current,
                  });
                  setMode({ kind: "new", config });
                  syncUrlReviewParam(null);
                }}
                onClose={requestCloseDrawer}
              />
            )}

            {mode.kind === "locked" && (
              <ReviewUnlockPanel
                accessToken={reviewAccessToken}
                review={mode.review}
                onBack={() => {
                  setMode({ kind: "list" });
                  syncUrlReviewParam(null);
                  void loadList({ silent: true });
                }}
                onClose={() => setDrawerOpen(false)}
                onUnlocked={(detail) => {
                  markSeen(detail.code, detail.updatedAt);
                  if (!detail.locked) {
                    applyRestoredDraft(
                      draftKeyForDetail(revisionId, detail.code),
                    );
                  }
                  restoreEditors(detail);
                  setMode({ kind: "detail", review: detail });
                  applyPendingDeepLink(detail);
                  void loadList({ silent: true });
                }}
              />
            )}

            {(mode.kind === "detail" || mode.kind === "new") && (
              <ReviewDetailPanel
                unread={unread}
                onCompare={(item) => {
                  setActiveItemId(item.id);
                  setSelectedShapeIndex(null);
                  channelRef.current?.send({
                    type: "focus-item",
                    itemId: item.id,
                  });
                }}
                chapterMenu={toolbarVisible ? null : chapterMenu}
                reportTitle={title}
                review={mode.kind === "detail" ? mode.review : null}
                pendingTitle={
                  mode.kind === "new" ? mode.config.title : undefined
                }
                pendingHasPasscode={
                  mode.kind === "new" ? Boolean(mode.config.passcode) : false
                }
                isOwner={isOwner}
                showMarks={showMarks}
                visibleItems={visibleItems}
                query={query}
                onQuery={(v) => {
                  if (v.order !== query.order) {
                    preferredOrder.current = v.order;
                    storePref("order", v.order);
                  }
                  if (v.unread && !query.unread) setStatusFilter("all");
                  setQuery(v);
                }}
                onStep={stepVisibleItem}
                continuous={continuous}
                onContinuous={(v) => {
                  setContinuous(v);
                  storePref("continuous", v ? "on" : "off");
                }}
                statusFilter={statusFilter}
                currentIndex={currentIndex}
                selectedItemId={selectedItemId}
                hoveredItemId={hoveredItemId}
                editingItemId={editingItemId}
                editBody={editBody}
                reanchoringItemId={reanchoringItemId}
                orphanedIds={orphanedIds}
                sections={sections}
                draftAnchor={draftAnchor}
                draftBody={draftBody}
                useInlineCanvasComposer={useInlineCanvasComposer}
                submittingItem={submittingItem}
                fromQueue={!!queueOrigin}
                onBack={requestBackToList}
                onClose={requestCloseDrawer}
                onToggleShowMarks={() => setShowMarks((s) => !s)}
                onStatusFilterChange={(status) => {
                  setStatusFilter(status);
                  setQuery((prev) => ({ ...prev, previous: false }));
                }}
                onSelectItem={handleSelectItem}
                onRestoreCameraView={handleSelectItem}
                onHoverItem={setHoveredItemId}
                onStartEditItem={startEdit}
                bare={displayMode === "bare"}
                reply={reply}
                onReplyChange={(next) => {
                  if (dirtyReply && next && next.itemId !== reply?.itemId) {
                    toast.info("请先发送或取消正在填写的回复");
                    return;
                  }
                  setReply(next);
                }}
                onEditBodyChange={setEditBody}
                onCancelEditItem={() => setEditingItemId(null)}
                onStartReanchor={(item) => {
                  if (draftAnchor || dirtyEdit || dirtyReply) {
                    toast.info("请先完成当前编辑");
                    return;
                  }
                  setShowMarks(true);
                  setReanchoringItemId(item.id);
                  setActiveItemId(item.id);
                  setTool("rect");
                }}
                onCancelReanchor={() => {
                  setReanchoringItemId(null);
                  setTool("pointer");
                }}
                onChangeDraftAnchor={(anchor) => {
                  pushHistory({
                    kind: "draft",
                    before: draftAnchor,
                    after: anchor,
                  });
                  setDraftAnchor(anchor);
                  setSelectedShapeIndex(null);
                }}
                onDraftBodyChange={setDraftBody}
                onCancelDraft={() => cancelDraftActionRef.current()}
                onSubmitDraft={handleSubmitDraft}
                onUpdateItem={handleUpdateItem}
                onDeleteItem={handleDeleteItem}
                onScheduleDeleteItem={handleScheduleDeleteItem}
                onCreateReply={handleCreateReply}
                onDeleteReply={handleDeleteReply}
                onUpdateReviewMeta={handleUpdateReviewMeta}
                onDeleteReview={handleDeleteReview}
              />
            )}
          </aside>
        </div>
      )}

      {/* 存在未保存草稿时离开确认弹窗 */}
      <Modal
        open={pendingExit !== null}
        onClose={() => setPendingExit(null)}
        title="放弃未保存的内容？"
      >
        <p className="type-body text-[var(--text-secondary)]">
          离开后，未保存的标注、批注修改和回复将丢失。
        </p>
        <div className="modal-actions">
          <button
            type="button"
            onClick={() => setPendingExit(null)}
            className="btn-secondary"
          >
            继续编辑
          </button>
          <button
            type="button"
            onClick={() => {
              if (pendingExit) executeExit(pendingExit);
            }}
            className="btn-danger"
          >
            放弃草稿
          </button>
        </div>
      </Modal>
    </div>
  );
}
