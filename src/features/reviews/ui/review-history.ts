import type {
  AnnotationShapePayload,
  TextQuotePayload,
  ProposedReviewAnchor,
} from "@/features/report-protocol/report-review-protocol";
export type EditableItemPayload = AnnotationShapePayload | TextQuotePayload;
export type HistoryEntry =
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

type History = { undo: HistoryEntry[]; redo: HistoryEntry[] };
type Action =
  | { type: "clear" }
  | { type: "push"; entry: HistoryEntry }
  | { type: "drop"; itemId: string }
  | { type: "undo" | "redo"; entry: HistoryEntry };
export const emptyHistory: History = { undo: [], redo: [] };

export function reviewHistory(state: History, action: Action): History {
  switch (action.type) {
    case "clear":
      return emptyHistory;
    case "push":
      return { undo: [...state.undo.slice(1 - MAX_HISTORY), action.entry], redo: [] };
    case "drop": {
      const keep = (entry: HistoryEntry) => entry.kind === "draft" || entry.itemId !== action.itemId;
      return { undo: state.undo.filter(keep), redo: state.redo.filter(keep) };
    }
    case "undo":
    case "redo": {
      const from = action.type;
      const to = from === "redo" ? "undo" : "redo";
      if (state[from].at(-1) !== action.entry) return state;
      return { ...state, [from]: state[from].slice(0, -1), [to]: [...state[to], action.entry] };
    }
  }
}
