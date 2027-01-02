import { expect, it } from "vitest";
import { emptyHistory, reviewHistory, type HistoryEntry } from "./review-history";
import { initialQueue, reviewQueueState } from "./review-queue-state";
import { startEditDraft, restoreEditDraft } from "./review-drafts";

it("草稿恢复保留编辑起点，不能借页面刷新覆盖他人的新内容", () => {
  const item = { id: "a", body: "原文", updatedAt: "v1" };
  const draft = { ...startEditDraft(item), body: "我的修改" };
  const current = { ...item, body: "他人修改", updatedAt: "v2" };
  expect(restoreEditDraft([current], draft)).toEqual(draft);
  expect(restoreEditDraft([], draft)).toBeNull();
  expect(restoreEditDraft([item], { ...draft, expectedUpdate: undefined })).toBeNull();
});
it("撤销和重做作为单个状态转换，新分支丢弃旧的重做历史", () => {
  const entry: HistoryEntry = { kind: "draft", before: null, after: null, cancelledBody: "草稿" };
  let state = emptyHistory;
  for (let i = 0; i < 45; i++) state = reviewHistory(state, { type: "push", entry });
  expect(state.undo).toHaveLength(40);
  const undo = reviewHistory(state, { type: "undo", entry });
  expect(undo.redo).toEqual([entry]);
  expect(reviewHistory(undo, { type: "redo", entry })).toEqual(state);
  expect(reviewHistory(undo, { type: "push", entry })).toEqual(state);
});
it("取消汇总后忽略迟到结果，区分空列表和读取失败", () => {
  const loading = reviewQueueState(initialQueue, { type: "load" });
  expect(reviewQueueState(loading, { type: "finish", rows: [] }).phase).toBe("ready");
  expect(reviewQueueState(loading, { type: "finish", rows: null }).phase).toBe("failed");
  const cancelled = reviewQueueState(loading, { type: "cancel" });
  expect(reviewQueueState(cancelled, { type: "finish", rows: [] })).toBe(initialQueue);
});

it("待处理汇总忽略迟到的旧回复，删除与退出后不被旧请求复活", () => {
  const item = {
    id: "a",
    reviewId: "r",
    pinNumber: 1,
    anchorType: "document",
    anchorPayload: {},
    category: "note",
    body: "更新",
    resolution: "open",
    resolvedAt: null,
    versionNumber: 1,
    snapshotId: "1234abcd",
    createdByRole: "owner",
    createdByName: "作者",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    replies: [],
  } as const;
  const row = {
    id: "r",
    code: "c",
    title: "测试",
    locked: false,
    createdAt: item.createdAt,
    reportVersionNumber: 1,
    items: [{ ...item, replies: [] }],
  };
  const loaded = reviewQueueState(reviewQueueState(initialQueue, { type: "load" }), {
    type: "finish",
    rows: [row],
  });
  const late = {
    type: "replace-item" as const,
    item: { ...item, updatedAt: item.createdAt, body: "旧回复", replies: [] },
  };
  expect(reviewQueueState(loaded, late)).toEqual(loaded);
  const deleted = reviewQueueState(loaded, { type: "remove-item", code: "c", itemId: "a" });
  expect(reviewQueueState(deleted, late).rows?.[0].items).toEqual([]);
  expect(reviewQueueState(reviewQueueState(loaded, { type: "reset" }), late)).toEqual(initialQueue);
});
