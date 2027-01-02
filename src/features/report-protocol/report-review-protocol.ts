/**
 * 汇报审阅 iframe ↔ 可信父页协议契约。
 *
 * 安全原则：
 * - 上传汇报运行于无 allow-same-origin 的双重沙箱；
 * - iframe 桥接只负责呈现叠加标注与提议锚点位置，不直接写库、不接触任何主站凭证；
 * - 所有上行消息均经 bridgeToken 与 e.source 双重校验，且锚点 payload 在服务端与父页均做白名单结构校验。
 */

/** 沙箱内的批注只接收平台设计角色，不继承上传文档的外观。 */
export const REVIEW_THEME_ROLES = [
  "surface",
  "surface-sunken",
  "control-bg",
  "control-hover",
  "text-primary",
  "text-secondary",
  "text-disabled",
  "text-on-fill",
  "border-control",
  "accent",
  "accent-hover",
  "accent-text",
  "accent-border",
  "danger-text",
  "shadow-floating",
  "review-composer-min-width",
  "review-composer-width",
  "review-composer-max-width",
  "radius-inline",
  "reading-scrim",
  "radius-pill",
  "radius-circle",
  "radius-control",
  "radius-panel",
  "control-height-compact",
  "control-width-short",
  "control-height-row",
  "font-size-caption",
  "font-size-pin",
  "font-size-compact",
  "font-size-body",
  "line-height-caption",
  "line-height-pin",
  "line-height-compact",
  "line-height-body",
  "font-weight-bold",
  "font-weight-medium",
  "disabled-opacity",
] as const;

export type ReviewDrawTool =
  "pointer" | "rect" | "ellipse" | "arrow" | "freehand" | "pin";

/** 色板、标注线和编号底色共用同一色值，状态色仅供展示。 */
export const REVIEW_MARK_COLORS = {
  danger: "#ff3b30",
  warning: "#fa6500",
  rose: "#ff2d69",
  magenta: "#e337ca",
  purple: "#914bff",
  indigo: "#5d5fff",
  accent: "#0084ff",
} as const;

export const REVIEW_DISPLAY_COLORS = {
  ...REVIEW_MARK_COLORS,
  resolved: "#00a345",
  wontfix: "#616375",
} as const;

export type ReviewMarkColor = keyof typeof REVIEW_MARK_COLORS;
export const DEFAULT_REVIEW_MARK_COLOR: ReviewMarkColor = "danger";

export type ReviewAnchorType =
  "annotation_shape" | "text_quote" | "section" | "document";

type ReviewContainerFingerprint = {
  sectionTitle: string;
  sectionIndex: number;
  containerTag: string;
  containerClass: string;
  containerIndex: number;
  elementId: string;
  detailsSummary: string;
  rowKey: string;
  label: string;
  /** 3Dmol 视图相机视角（8 维有限数组），点击批注时自动还原视角 */
  cameraView?: number[];
  /** 同一容器内优先识别稳定标识，匿名视图按画布顺序定位。 */
  viewerId?: string;
  viewerIndex?: number;
  cameraMode?: string;
  /** 所属分页表格/卡片的页码（1-based）与分页栏索引，点击批注时自动翻回原页 */
  pageNumber?: number;
  pagerIndex?: number;
  /** 章内纵向位置，用于跨容器的批注排序。 */
  sectionY?: number;
  /** 落点附近上下文，用于侧栏摘要与清单。 */
  nearbyText?: string;
};

type VectorShape =
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "ellipse"; x: number; y: number; w: number; h: number }
  | { kind: "arrow"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "freehand"; points: [number, number][] }
  | { kind: "pin"; x: number; y: number };

export type AnnotationShapePayload = {
  thumbnail?: string;
  color: ReviewMarkColor;
  container: ReviewContainerFingerprint;
  shapes: VectorShape[];
};

export type TextQuotePayload = {
  pageNumber?: number;
  pagerIndex?: number;
  sectionY?: number;
  color: ReviewMarkColor;
  exact: string;
  prefix: string;
  suffix: string;
  sectionTitle: string;
  sectionIndex: number;
  detailsSummary: string;
};

export type SectionAnchorPayload = {
  sectionTitle: string;
  sectionIndex: number;
  elementId: string;
};

type DocumentAnchorPayload = Record<string, never>;

export type ReviewAnchorPayload =
  | AnnotationShapePayload
  | TextQuotePayload
  | SectionAnchorPayload
  | DocumentAnchorPayload;

export type ProposedReviewAnchor =
  | { anchorType: "annotation_shape"; anchorPayload: AnnotationShapePayload }
  | { anchorType: "text_quote"; anchorPayload: TextQuotePayload }
  | { anchorType: "section"; anchorPayload: SectionAnchorPayload }
  | { anchorType: "document"; anchorPayload: DocumentAnchorPayload };

export type ReviewSectionOutline = {
  sectionIndex: number;
  sectionTitle: string;
  elementId: string;
};

/** 父页下发给 iframe 覆盖层渲染的脱敏批注条目。 */
export type ReviewOverlayItem = ProposedReviewAnchor & {
  id: string;
  pinNumber: number;
  badgeText: string;
  resolved: boolean;
  preview: string;
  authorName?: string;
  replyCount?: number;
  color: keyof typeof REVIEW_DISPLAY_COLORS;
};

export type ReadingPosition = {
  /** 仅本机续读或讲解使用，不写入分享位置。 */
  searches?: string[];
  label?: string;
  state?: string;
  sectionIndex: number;
  offset: number;
  y: number;
};

/** 本机记录和沙箱消息共用相同的位置边界。 */
export function isReadingPosition(value: unknown): value is ReadingPosition {
  if (!value || typeof value !== "object") return false;
  const pos = value as Partial<ReadingPosition>;
  return (
    typeof pos.sectionIndex === "number" &&
    Number.isSafeInteger(pos.sectionIndex) &&
    pos.sectionIndex >= 0 && pos.sectionIndex < 10000 &&
    typeof pos.y === "number" &&
    Number.isSafeInteger(pos.y) &&
    pos.y >= 0 && pos.y < 1e7 &&
    typeof pos.offset === "number" &&
    Number.isSafeInteger(pos.offset) &&
    Math.abs(pos.offset) < 1e7 &&
    (pos.state === undefined ||
      (typeof pos.state === "string" && pos.state.length <= 2400)) &&
    (pos.label === undefined ||
      (typeof pos.label === "string" && pos.label.length <= 40)) &&
    (pos.searches === undefined ||
      (Array.isArray(pos.searches) && pos.searches.length <= 32 &&
        pos.searches.every((q) => typeof q === "string" && q.length <= 240)))
  );
}

export type ProjectReport = {
  title: string;
  date: string;
  href: string;
  current: boolean;
};
export type ReviewParentCommand =
  | { type: "peek-original"; active: boolean }
  | { type: "reset-section"; sectionIndex: number }
  | {
      type: "find-text";
      text: string;
      hit?: number;
      step?: number;
      interactive?: boolean;
    }
  | { type: "open-source"; id: string }
  | { type: "locate-issue"; key: string }
  | { type: "find-page"; page: number }
  | { type: "open-entry"; id: string }
  | { type: "preflight" }
  | { type: "watch-reading-entry" }
  | { type: "return-position" }
  | { type: "scroll-top" }
  | {
      type: "resume-position";
      position: ReadingPosition;
      recordReturn?: boolean;
    }
  | {
      type: "sync-state";
      theme?: Record<string, string>;
      enabled: boolean;
      canAnnotate: boolean;
      showMarks: boolean;
      currentOnly?: boolean;
      floatingDrawer?: boolean;
      drawerCollapsed?: boolean;
      tool: ReviewDrawTool;
      color: ReviewMarkColor;
      currentItemId: string | null;
      activeItemId: string | null;
      hoveredItemId?: string | null;
      selectedShapeIndex?: number | null;
      items: ReviewOverlayItem[];
      draftAnchor: ProposedReviewAnchor | null;
      draftBody?: string;
      submittingDraft?: boolean;
    }
  | {
      type: "visible-area";
      left: number;
      width: number;
    }
  | {
      type: "focus-item";
      itemId: string;
    }
  | {
      type: "nudge-selected";
      dxPx: number;
      dyPx: number;
    }
  | {
      type: "set-space-pan";
      active: boolean;
    }
  | {
      type: "scroll-section";
      sectionIndex: number;
      sectionTitle: string;
    }
  | {
      type: "set-presentation";
      active: boolean;
      trackPointer: boolean;
      trackScroll: boolean;
    }
  | {
      type: "scroll-by";
      dx: number;
      dy: number;
    }
  | {
      type: "probe-focus-target";
      commit: boolean;
      x: number;
      y: number;
    }
  | {
      type: "step-card";
      delta?: -1 | 1;
      index?: number;
    };

export type PresentationRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function clampCoord(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(-2, Math.min(3, Math.round(value * 1_000_000) / 1_000_000));
}

function clampSize(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(4, Math.round(value * 1_000_000) / 1_000_000));
}

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function cleanInt(value: unknown, fallback = -1): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return fallback;
  return Math.max(-1, Math.min(10000, value));
}

export function sanitizeReviewColor(value: unknown): ReviewMarkColor {
  return typeof value === "string" && Object.hasOwn(REVIEW_MARK_COLORS, value)
    ? (value as ReviewMarkColor)
    : DEFAULT_REVIEW_MARK_COLOR;
}

export function sanitizeVectorShape(raw: unknown): VectorShape | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  switch (obj.kind) {
    case "rect":
    case "ellipse": {
      const x = clampCoord(obj.x);
      const y = clampCoord(obj.y);
      const w = clampSize(obj.w);
      const h = clampSize(obj.h);
      if (x === null || y === null || w === null || h === null) return null;
      if (w < 0.0001 || h < 0.0001) return null;
      return { kind: obj.kind, x, y, w, h };
    }
    case "arrow": {
      const x1 = clampCoord(obj.x1);
      const y1 = clampCoord(obj.y1);
      const x2 = clampCoord(obj.x2);
      const y2 = clampCoord(obj.y2);
      if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
      if (Math.hypot(x2 - x1, y2 - y1) < 0.0001) return null;
      return { kind: "arrow", x1, y1, x2, y2 };
    }
    case "pin": {
      const x = clampCoord(obj.x);
      const y = clampCoord(obj.y);
      if (x === null || y === null) return null;
      return { kind: "pin", x, y };
    }
    case "freehand": {
      if (!Array.isArray(obj.points) || obj.points.length < 2) return null;
      const points: [number, number][] = [];
      for (const pt of obj.points.slice(0, 120)) {
        if (!Array.isArray(pt) || pt.length !== 2) continue;
        const px = clampCoord(pt[0]);
        const py = clampCoord(pt[1]);
        if (px !== null && py !== null) points.push([px, py]);
      }
      if (points.length < 2) return null;
      return { kind: "freehand", points };
    }
    default:
      return null;
  }
}

function sanitizeCameraView(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== 8) return undefined;
  const out: number[] = [];
  for (const n of raw) {
    if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
    if (Math.abs(n) > 100000) return undefined;
    out.push(Math.round(n * 10000) / 10000);
  }
  return out;
}

function readingOrderFields(obj: Record<string, unknown>) {
  const fp: Pick<TextQuotePayload, "sectionY" | "pageNumber" | "pagerIndex"> =
    {};
  if (
    typeof obj.sectionY === "number" &&
    obj.sectionY >= 0 &&
    obj.sectionY <= 1
  ) {
    fp.sectionY = Math.round(obj.sectionY * 1e6) / 1e6;
  }
  if (
    typeof obj.pageNumber === "number" &&
    Number.isInteger(obj.pageNumber) &&
    obj.pageNumber >= 1 &&
    obj.pageNumber <= 200
  ) {
    fp.pageNumber = obj.pageNumber;
    if (
      typeof obj.pagerIndex === "number" &&
      Number.isInteger(obj.pagerIndex) &&
      obj.pagerIndex >= 0 &&
      obj.pagerIndex <= 20
    ) {
      fp.pagerIndex = obj.pagerIndex;
    }
  }
  return fp;
}

export function sanitizeContainerFingerprint(
  raw: unknown,
): ReviewContainerFingerprint {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fp: ReviewContainerFingerprint = {
    sectionTitle: cleanStr(obj.sectionTitle, 120),
    sectionIndex: cleanInt(obj.sectionIndex, -1),
    containerTag: cleanStr(obj.containerTag, 24).toLowerCase() || "section",
    containerClass: cleanStr(obj.containerClass, 80),
    containerIndex: cleanInt(obj.containerIndex, 0),
    elementId: cleanStr(obj.elementId, 80),
    detailsSummary: cleanStr(obj.detailsSummary, 140),
    rowKey: cleanStr(obj.rowKey, 80),
    label: cleanStr(obj.label, 80) || "页面区域",
  };
  const cameraView = sanitizeCameraView(obj.cameraView);
  if (cameraView) {
    fp.cameraView = cameraView;
    const viewerId = cleanStr(obj.viewerId, 96);
    const cameraMode = cleanStr(obj.cameraMode, 80);
    if (viewerId) fp.viewerId = viewerId;
    if (cameraMode) fp.cameraMode = cameraMode;
    if (
      typeof obj.viewerIndex === "number" &&
      Number.isInteger(obj.viewerIndex) &&
      obj.viewerIndex >= 0 &&
      obj.viewerIndex < 256
    ) {
      fp.viewerIndex = obj.viewerIndex;
    }
  }
  Object.assign(fp, readingOrderFields(obj));
  const nearbyText = cleanStr(obj.nearbyText, 180);
  if (nearbyText) fp.nearbyText = nearbyText;
  return fp;
}

// 只接受缩略图生成器的基线 JPEG，限制编码长度、解码尺寸和文件结束标记。
function isReviewThumbnail(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 65536 ||
    !value.startsWith("data:image/jpeg;base64,/9j/")
  )
    return false;
  try {
    const bytes = atob(value.slice(23));
    const byte = (n: number) => bytes.charCodeAt(n);
    const word = (n: number) => byte(n) * 256 + byte(n + 1);
    if (word(bytes.length - 2) !== 0xffd9) return false;
    let size = false;
    for (let i = 2; i + 4 < bytes.length;) {
      const tag = word(i),
        length = word(i + 2);
      if (tag === 0xffda) return size;
      if (tag === 0xffc0 || tag === 0xffc2) {
        const h = word(i + 5),
          w = word(i + 7);
        if (size || w < 1 || h < 1 || w > 720 || h > 480) return false;
        size = true;
      }
      if (byte(i) !== 255 || length < 2) return false;
      i += length + 2;
    }
  } catch {
    return false;
  }
  return false;
}

/** 校验并规范化来自客户端或 iframe 的锚点输入，拒绝畸形或超限数据。 */
export function sanitizeReviewAnchor(
  anchorType: unknown,
  anchorPayload: unknown,
): ProposedReviewAnchor | null {
  const payload =
    anchorPayload && typeof anchorPayload === "object"
      ? (anchorPayload as Record<string, unknown>)
      : {};

  switch (anchorType) {
    case "annotation_shape": {
      if (!Array.isArray(payload.shapes) || payload.shapes.length === 0)
        return null;
      if (
        payload.thumbnail !== undefined &&
        !isReviewThumbnail(payload.thumbnail)
      )
        return null;
      const shapes: VectorShape[] = [];
      for (const item of payload.shapes.slice(0, 12)) {
        const clean = sanitizeVectorShape(item);
        if (clean) shapes.push(clean);
      }
      if (shapes.length === 0) return null;
      return {
        anchorType: "annotation_shape",
        anchorPayload: {
          color: sanitizeReviewColor(payload.color),
          container: sanitizeContainerFingerprint(payload.container),
          shapes,
          ...(typeof payload.thumbnail === "string" && payload.thumbnail ? { thumbnail: payload.thumbnail } : {}),
        },
      };
    }
    case "text_quote": {
      const exact = cleanStr(payload.exact, 300);
      if (exact.length < 1) return null;
      return {
        anchorType: "text_quote",
        anchorPayload: {
          color: sanitizeReviewColor(payload.color),
          ...readingOrderFields(payload),
          exact,
          prefix: cleanStr(payload.prefix, 64),
          suffix: cleanStr(payload.suffix, 64),
          sectionTitle: cleanStr(payload.sectionTitle, 120),
          sectionIndex: cleanInt(payload.sectionIndex, -1),
          detailsSummary: cleanStr(payload.detailsSummary, 140),
        },
      };
    }
    case "section": {
      const sectionTitle = cleanStr(payload.sectionTitle, 120);
      if (!sectionTitle) return null;
      return {
        anchorType: "section",
        anchorPayload: {
          sectionTitle,
          sectionIndex: cleanInt(payload.sectionIndex, 0),
          elementId: cleanStr(payload.elementId, 80),
        },
      };
    }
    case "document":
      return {
        anchorType: "document",
        anchorPayload: {},
      };
    default:
      return null;
  }
}

/** 根据锚点中图形类型生成简洁中文摘要标签。 */
export function describeShapesLabel(shapes: VectorShape[]): string {
  if (shapes.length === 0) return "标记";
  const names: Record<VectorShape["kind"], string> = {
    rect: "方框",
    ellipse: "圆圈",
    arrow: "箭头",
    freehand: "圈画",
    pin: "图钉",
  };
  const unique = Array.from(new Set(shapes.map((s) => names[s.kind])));
  if (shapes.length === 1) return unique[0]!;
  return `${unique.slice(0, 2).join("+")}（${shapes.length} 处）`;
}
