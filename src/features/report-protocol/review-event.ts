import { z } from "zod";
import {
  isReadingPosition,
  sanitizeReviewAnchor,
  type ReadingPosition,
} from "./report-review-protocol";

// 宿主在消息边界执行解析，沙箱只依赖推导出的类型，避免把校验库打进每份汇报。
const shortcut = z.enum([
  "undo",
  "redo",
  "delete-selected",
  "cancel",
  "prev-item",
  "next-item",
  "toggle-collapse",
  "nudge:up",
  "nudge:down",
  "nudge:left",
  "nudge:right",
  "nudge:up-lg",
  "nudge:down-lg",
  "nudge:left-lg",
  "nudge:right-lg",
  "tool:pointer",
  "tool:rect",
  "tool:ellipse",
  "tool:arrow",
  "tool:freehand",
  "tool:pin",
]);
export type ReviewShortcutAction = z.infer<typeof shortcut>;
const itemId = z.string().min(1);
const count = z.int().nonnegative();
const body = z.string().max(2500);
const search = { query: z.string().max(120), rows: z.array(z.string().max(120)).max(40) };
const rect = z.object({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() });
const sections = z
  .array(
    z.strictObject({
      sectionIndex: count,
      sectionTitle: z.string().max(120),
      elementId: z.string(),
    }),
  )
  .max(2000)
  .refine((rows) => rows.every((row, i) => row.sectionIndex === i));
const payload = z.record(z.string(), z.unknown());
const anchor = z
  .strictObject({ anchorType: z.string(), anchorPayload: payload })
  .transform((value, ctx) => {
    const clean = sanitizeReviewAnchor(value.anchorType, value.anchorPayload);
    if (clean) return clean;
    ctx.addIssue({ code: "custom", message: "invalid anchor" });
    return z.NEVER;
  });
const shape = payload.transform((value, ctx) => {
  const clean = sanitizeReviewAnchor("annotation_shape", value);
  if (clean?.anchorType === "annotation_shape") return clean.anchorPayload;
  ctx.addIssue({ code: "custom", message: "invalid shape" });
  return z.NEVER;
});

const event = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ready") }),
  z.strictObject({ type: z.literal("sections"), sections }),
  z.strictObject({
    type: z.literal("present-pointer"),
    x: z.number(),
    y: z.number(),
    altKey: z.boolean(),
    shiftKey: z.boolean(),
  }),
  z.strictObject({ type: z.literal("present-scroll"), x: z.number(), y: z.number() }),
  z.strictObject({
    type: z.literal("focus-target"),
    commit: z.boolean(),
    rect: rect.nullable(),
    scrollX: z.number(),
    scrollY: z.number(),
  }),
  z.strictObject({ type: z.literal("presentation-cards"), current: count, total: count.max(2000) }),
  z.strictObject({
    type: z.literal("present-key"),
    key: z.string().min(1).max(24),
    shiftKey: z.boolean(),
    metaKey: z.boolean(),
    ctrlKey: z.boolean(),
    altKey: z.boolean(),
    kind: z.enum(["down", "up"]),
  }),
  z.strictObject({
    type: z.literal("reading-position"),
    position: z.custom<ReadingPosition>(isReadingPosition),
    jumped: z.boolean(),
    scrollScreens: z.number().nonnegative().nullable(),
    depth: count.max(20),
  }),
  z
    .strictObject({
      type: z.literal("find-result"),
      ...search,
      current: count,
      total: count,
      filtersChanged: z.boolean(),
    })
    .refine((row) => row.current <= row.total),
  z.strictObject({ type: z.literal("find-page"), ...search, page: count }),
  z.strictObject({
    type: z.literal("chapter-key"),
    key: z.string().regex(/^(?:[0-9]|Enter|Escape|Backspace)$/),
  }),
  z.strictObject({ type: z.literal("source-missing") }),
  z.strictObject({ type: z.literal("preflight-result"), issues: z.array(z.string().max(72)).max(60) }),
  z.strictObject({ type: z.literal("talk-step"), step: z.literal([1, -1]) }),
  z.strictObject({ type: z.literal("open-find") }),
  z.strictObject({ type: z.literal("close-find") }),
  z.strictObject({ type: z.literal("reading-dismiss") }),
  z.strictObject({ type: z.literal("reading-enter") }),
  z.strictObject({ type: z.literal("back-to-top-visibility"), visible: z.boolean() }),
  z.strictObject({ type: z.literal("propose-anchor"), anchor }),
  z.strictObject({ type: z.literal("update-draft-anchor"), anchor }),
  z.strictObject({ type: z.literal("update-item-anchor"), itemId, anchorPayload: shape }),
  z.strictObject({ type: z.literal("draft-body-change"), body }),
  z.strictObject({ type: z.literal("submit-draft"), body: body.optional() }),
  z.strictObject({ type: z.literal("cancel-draft") }),
  z.strictObject({ type: z.literal("select-item"), itemId }),
  z.strictObject({ type: z.literal("hover-item"), itemId: itemId.nullable() }),
  z.strictObject({ type: z.literal("edit-item"), itemId }),
  z
    .strictObject({
      type: z.literal("select-shape"),
      targetKind: z.enum(["draft", "item"]),
      itemId: itemId.nullable(),
      shapeIndex: count.max(11),
    })
    .refine((value) => (value.targetKind === "draft") === (value.itemId === null)),
  z.strictObject({ type: z.literal("shortcut"), action: shortcut }),
  z.strictObject({ type: z.literal("pan-x"), deltaX: z.number().min(-4000).max(4000) }),
  z.strictObject({ type: z.literal("reveal-x"), x: z.number().min(-200).max(8000) }),
  z.strictObject({ type: z.literal("cancel-tool") }),
  z.strictObject({
    type: z.literal("anchor-status"),
    matchedIds: z.array(itemId),
    orphanedIds: z.array(itemId),
  }),
]);

export type ReviewIframeEvent = z.output<typeof event>;

export function parseReviewIframeMessage(value: unknown, token: string): ReviewIframeEvent | null {
  if (!value || typeof value !== "object" || !("bridgeToken" in value) || value.bridgeToken !== token)
    return null;
  const { bridgeToken: _, ...message } = value;
  const result = event.safeParse(message);
  return result.success ? result.data : null;
}
