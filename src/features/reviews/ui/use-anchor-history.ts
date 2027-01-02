import {
  useCallback,
  useReducer,
  useRef,
  type RefObject,
  type Dispatch,
  type SetStateAction,
} from "react";
import { toast } from "sonner";
import type { ProposedReviewAnchor } from "@/features/report-protocol/report-review-protocol";
import type { ReviewItemView } from "../review-types";
import { patchReviewItem } from "../review-client";
import { withItems, type DrawerMode } from "./review-drawer";
import {
  reviewHistory,
  emptyHistory,
  type HistoryEntry,
  type EditableItemPayload,
} from "./review-history";

function updateAnchor(item: ReviewItemView, payload: EditableItemPayload): ReviewItemView {
  if (item.anchorType === "annotation_shape" && "shapes" in payload)
    return { ...item, anchorPayload: payload };
  if (item.anchorType === "text_quote" && "exact" in payload) return { ...item, anchorPayload: payload };
  return item;
}

export function useAnchorHistory(
  reviewAccessToken: string,
  modeRef: RefObject<DrawerMode>,
  setMode: Dispatch<SetStateAction<DrawerMode>>,
  setDraftAnchor: Dispatch<SetStateAction<ProposedReviewAnchor | null>>,
  setDraftBody: Dispatch<SetStateAction<string>>,
  markSeen: (code: string, updatedAt?: string) => void,
) {
  const [{ undo: undoStack, redo: redoStack }, historyDispatch] = useReducer(
    reviewHistory,
    emptyHistory,
  );
  const clearHistory = useCallback(() => {
    historyDispatch({ type: "clear" });
  }, []);

  const pushHistory = useCallback((entry: HistoryEntry) => {
    historyDispatch({ type: "push", entry });
  }, []);

  // 每条批注最多一个在途写入。连续拖动、换色与撤销只排队最后一个完整锚点。
  const anchorWrites = useRef(new Map<string, { next: EditableItemPayload | null }>());
  const persistItemAnchor = useCallback(
    async (
      reviewCode: string,
      itemId: string,
      anchorPayload: EditableItemPayload,
      fallbackPayload: EditableItemPayload,
    ) => {
      const active = modeRef.current;
      if (active.kind !== "detail" || active.review.code !== reviewCode) return;
      const original = active.review.items.find((item) => item.id === itemId);
      if (!original) return;

      function update(transform: (item: ReviewItemView) => ReviewItemView) {
        setMode((cur) =>
          cur.kind === "detail" && cur.review.code === reviewCode
            ? withItems(
                cur.review,
                cur.review.items.map((item) => (item.id === itemId ? transform(item) : item)),
              )
            : cur,
        );
      }
      update((item) => updateAnchor(item, anchorPayload));
      const writes = anchorWrites.current;
      const pending = writes.get(itemId);
      if (pending) {
        pending.next = anchorPayload;
        return;
      }

      const job: { next: EditableItemPayload | null } = { next: anchorPayload };
      writes.set(itemId, job);
      let version = original.updatedAt;
      let confirmed = fallbackPayload;
      try {
        while (job.next) {
          const next = job.next;
          job.next = null;
          const expectedUpdate = version;
          const res = await patchReviewItem(reviewAccessToken, reviewCode, itemId, {
            anchorPayload: next,
            expectedUpdate,
          });
          if (!res.ok) {
            update((item) => (item.updatedAt === expectedUpdate ? updateAnchor(item, confirmed) : item));
            historyDispatch({ type: "drop", itemId });
            toast.error(res.error);
            return;
          }
          const saved = res.data.item;
          version = saved.updatedAt;
          confirmed = next;
          markSeen(reviewCode, version);
          update((item) =>
            item.updatedAt === expectedUpdate
              ? { ...item, updatedAt: saved.updatedAt, changes: saved.changes }
              : item,
          );
        }
      } finally {
        writes.delete(itemId);
      }
    },
    [markSeen, reviewAccessToken, modeRef, setMode],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const entry = undoStack[undoStack.length - 1]!;
    historyDispatch({ type: "undo", entry });
    if (entry.kind === "draft") {
      setDraftAnchor(entry.before);
      if (entry.cancelledBody !== undefined) setDraftBody(entry.cancelledBody);
    } else {
      void persistItemAnchor(entry.reviewCode, entry.itemId, entry.before, entry.after);
    }
  }, [persistItemAnchor, undoStack, setDraftAnchor, setDraftBody]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const entry = redoStack[redoStack.length - 1]!;
    historyDispatch({ type: "redo", entry });
    if (entry.kind === "draft") {
      setDraftAnchor(entry.after);
      if (entry.cancelledBody !== undefined) setDraftBody("");
    } else {
      void persistItemAnchor(entry.reviewCode, entry.itemId, entry.after, entry.before);
    }
  }, [persistItemAnchor, redoStack, setDraftAnchor, setDraftBody]);

  return {
    anchorWrites,
    persistItemAnchor,
    clearHistory,
    pushHistory,
    handleUndo,
    handleRedo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
  };
}
