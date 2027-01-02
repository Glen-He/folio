import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/features/auth/auth";
import * as tokens from "@/features/sharing/report-share";
import { db } from "@/infrastructure/database/client";
import { withTransaction } from "@/infrastructure/database/transaction";
import { initializeSchema } from "@/infrastructure/database/migrations";
import { REVIEW_MARK_COLORS } from "@/infrastructure/database/migrations/039-review-mark-colors";
import { type AuthorizedReviewContext, reviewUnlockProof } from "./review-access";
import {
  createReview,
  createReviewItem,
  createReviewReply,
  deleteReview,
  getReviewDetail,
  listPendingReviews,
  MAX_REPLIES_PER_ITEM,
  updateReview,
  updateReviewItem,
} from "./review-store";

describe("审阅并发与数据契约", () => {
  let ctx: AuthorizedReviewContext;
  const noCookie = () => undefined;
  const initialItem = { anchorType: "document", anchorPayload: {}, body: "初稿" };
  beforeAll(async () => {
    const context = await auth.$context;
    await initializeSchema(() => context.runMigrations());
    const user = await context.internalAdapter.createUser(
      {
        name: "Review test",
        email: `review-${crypto.randomUUID()}@example.test`,
        emailVerified: true,
      },
      { method: "test" },
    );
    const reportId = crypto.randomUUID();
    ctx = {
      reportId,
      reportOwnerId: user.id,
      reportTitle: "test",
      versionNumber: 1,
      snapshotId: "1234abcd",
      sourceKind: "owner",
      sourceId: null,
      ownerDisplayName: "作者",
      isOwner: true,
    };
    await db.query(
      `INSERT INTO reports (id,user_id,slug,revision_id,title,date,size_bytes,storage_key,snapshot_id)
       VALUES ($1,$2,'r_review',$3,'review','2026-09-26',1,$4,$5)`,
      [
        reportId,
        user.id,
        crypto.randomUUID(),
        `a_${crypto.randomUUID().replaceAll("-", "")}`,
        ctx.snapshotId,
      ],
    );
  }, 30_000);
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    if (ctx) await db.query('DELETE FROM "user" WHERE id = $1', [ctx.reportOwnerId]);
  });

  it("短码碰撞后仍能在同一事务内创建首条批注", async () => {
    const { review } = await createReview(ctx, { title: "one" }, crypto.randomUUID());
    const generate = vi.spyOn(tokens, "generateShareToken").mockReturnValueOnce(review.code);
    const next = await createReview(ctx, { title: "two", initialItem }, crypto.randomUUID());
    expect(generate).toHaveBeenCalledTimes(2);
    expect(next.review.items).toHaveLength(1);
  });

  it("审阅、批注和回复重放返回同一记录，改密后不能借旧回执解锁", async () => {
    const key = crypto.randomUUID();
    const create = () => createReview(ctx, { title: "重试", initialItem }, key);
    const [first, second] = await Promise.all([create(), create()]);
    expect(first).toEqual(second);
    const { code } = first.review;
    const id = crypto.randomUUID();
    const item = () => createReviewItem(ctx, code, initialItem, noCookie, id);
    const [a, b] = await Promise.all([item(), item()]);
    expect(a.id).toBe(b.id);
    const replyKey = crypto.randomUUID();
    const reply = (body: string) => createReviewReply(ctx, code, a.id, { body }, noCookie, replyKey);
    expect(await reply("回复")).toEqual(await reply("回复"));
    await expect(reply("不同内容")).rejects.toMatchObject({ code: "OPERATION_CONFLICT" });
    await updateReview(ctx, code, { passcode: "1234" }, noCookie);
    await expect(create()).rejects.toMatchObject({ code: "OPERATION_CONFLICT" });
  });

  it("重试按规范化写入内容比较，字段顺序和默认值不影响回执", async () => {
    const id = crypto.randomUUID();
    const { review } = await createReview(ctx, { title: "重试内容", initialItem }, id);
    const replay = await createReview(
      ctx,
      {
        initialItem: {
          body: " 初稿 ",
          category: "suggestion",
          anchorPayload: {},
          anchorType: "document",
        },
        title: "重试内容",
        ownerOnly: false,
        verdict: "none",
      },
      id,
    );
    expect(replay.review.id).toBe(review.id);
    const itemKey = crypto.randomUUID();
    const first = await createReviewItem(ctx, review.code, initialItem, noCookie, itemKey);
    const again = await createReviewItem(
      ctx,
      review.code,
      { body: "初稿", anchorPayload: {}, anchorType: "document" },
      noCookie,
      itemKey,
    );
    expect(again.id).toBe(first.id);
    await expect(
      createReviewItem(ctx, review.code, { ...initialItem, body: "不同正文" }, noCookie, itemKey),
    ).rejects.toMatchObject({ code: "OPERATION_CONFLICT" });
  });

  it("待处理汇总排除仅作者可见、过期凭据和已处理项，并保留可搜索的回复", async () => {
    const hidden = await createReview(
      ctx,
      { title: "私有", ownerOnly: true, initialItem },
      crypto.randomUUID(),
    );
    const { review } = await createReview(
      ctx,
      { title: "待处理", passcode: "AB12", initialItem },
      crypto.randomUUID(),
    );
    const { code, id } = review;
    const done = await createReviewItem(ctx, code, initialItem, noCookie, crypto.randomUUID());
    await updateReviewItem(
      ctx,
      code,
      done.id,
      { resolution: "resolved", expectedUpdate: done.updatedAt },
      noCookie,
    );
    await createReviewReply(
      ctx,
      code,
      review.items[0].id,
      { body: "搜索词" },
      noCookie,
      crypto.randomUUID(),
    );
    const guest = { ...ctx, isOwner: false };
    const proof = () => reviewUnlockProof(id, 0);
    const visible = await listPendingReviews(guest, proof);
    expect(visible.some((row) => row.id === hidden.review.id)).toBe(false);
    expect(visible.find((row) => row.id === id)).not.toHaveProperty("itemCount");
    expect(visible.find((row) => row.id === id)).not.toHaveProperty("summary");
    expect(visible.find((row) => row.id === id)?.items).toMatchObject([
      { id: review.items[0].id, replies: [{ body: "搜索词" }] },
    ]);
    await updateReview(ctx, code, { passcode: "CD34" }, noCookie);
    expect((await listPendingReviews(guest, proof)).some((row) => row.id === id)).toBe(false);
    expect((await listPendingReviews(ctx, noCookie)).some((row) => row.id === id)).toBe(true);
  });

  it("不同审阅并发复用同一操作编号时，失败方回滚并报告冲突", async () => {
    const reviews = await Promise.all(
      ["甲", "乙"].map(
        async (title) => (await createReview(ctx, { title }, crypto.randomUUID())).review,
      ),
    );
    const key = crypto.randomUUID();
    const results = await Promise.allSettled(
      reviews.map((row) => createReviewItem(ctx, row.code, initialItem, noCookie, key)),
    );
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect(results.find((row) => row.status === "rejected")).toMatchObject({
      reason: { code: "OPERATION_CONFLICT" },
    });
    const counts = await Promise.all(
      reviews.map(async (row) => (await getReviewDetail(ctx, row.code, noCookie)).review.itemCount),
    );
    expect(counts.sort()).toEqual([0, 1]);
  });

  it("已删除审阅的短码重新分配后，原回执不能打开新记录", async () => {
    const key = crypto.randomUUID();
    const submit = () => createReview(ctx, { title: "原审阅" }, key);
    const first = await submit();
    await deleteReview(ctx, first.review.code, noCookie);
    vi.spyOn(tokens, "generateShareToken").mockReturnValueOnce(first.review.code);
    const second = await createReview(ctx, { title: "新审阅", passcode: "AB12" }, crypto.randomUUID());
    expect(second.review.code).toBe(first.review.code);
    await expect(submit()).rejects.toMatchObject({ code: "REVIEW_NOT_FOUND" });
  });

  it("最后一个回复名额只允许一次写入", async () => {
    const { review } = await createReview(ctx, { title: "reply", initialItem }, crypto.randomUUID());
    const item = review.items[0];
    await db.query(
      `INSERT INTO report_review_replies (id,item_id,author_role,author_name,body)
       SELECT gen_random_uuid()::text,$1,'owner','test','reply' FROM generate_series(1,$2::int)`,
      [item.id, MAX_REPLIES_PER_ITEM - 1],
    );
    const results = await Promise.allSettled(
      ["a", "b"].map((body) =>
        createReviewReply(ctx, review.code, item.id, { body }, noCookie, crypto.randomUUID()),
      ),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "REPLY_LIMIT_REACHED" },
    });
    const detail = await getReviewDetail(ctx, review.code, noCookie);
    expect(detail.status === "ok" && detail.review.items[0].replies.length).toBe(MAX_REPLIES_PER_ITEM);
  });

  it("并发改密各自递增授权版本，旧凭证不能覆盖新设置", async () => {
    const { review } = await createReview(ctx, { title: "locked", initialItem }, crypto.randomUUID());
    const guest = { ...ctx, isOwner: false };
    const results = await Promise.all(
      ["ABC1", "ABC2"].map((passcode) => updateReview(ctx, review.code, { passcode }, noCookie)),
    );
    expect(results.map((result) => result.accessEpoch).sort()).toEqual([1, 2]);
    const old = () => reviewUnlockProof(review.id, 1);
    await expect(updateReview(guest, review.code, { title: "changed" }, old)).rejects.toMatchObject({
      code: "REVIEW_PASSCODE_REQUIRED",
    });
    const detail = await getReviewDetail(guest, review.code, old);
    expect(detail).toMatchObject({ status: "locked", review: { title: "locked", itemCount: 1 } });
    expect(detail.review).not.toHaveProperty("items");
  });

  it("拒绝过期汇报坐标及同一批注上的过期编辑", async () => {
    const { review } = await createReview(ctx, { title: "changes", initialItem }, crypto.randomUUID());
    const stale = { ...ctx, snapshotId: "deadbeef" };
    await expect(
      createReviewItem(stale, review.code, initialItem, noCookie, crypto.randomUUID()),
    ).rejects.toMatchObject({ code: "REPORT_CHANGED" });
    const item = review.items[0];
    const changes = await Promise.allSettled(
      ["a", "b"].map((body) =>
        updateReviewItem(ctx, review.code, item.id, { body, expectedUpdate: item.updatedAt }, noCookie),
      ),
    );
    expect(changes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(changes.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "ITEM_CHANGED" },
    });
  });

  it("重标及撤销按最终锚点校验正文，拒绝整篇空批注且保留原数据", async () => {
    const shape = {
      anchorType: "annotation_shape",
      anchorPayload: {
        container: { sectionTitle: "章节", sectionIndex: 0, containerTag: "__card__" },
        shapes: [{ kind: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.25 }],
      },
    };
    const { review } = await createReview(
      ctx,
      { title: "重标", initialItem: shape },
      crypto.randomUUID(),
    );
    const first = review.items[0];
    const move = {
      expectedUpdate: first.updatedAt,
      anchorType: "document",
      anchorPayload: {},
      reanchor: true,
    };
    await expect(updateReviewItem(ctx, review.code, first.id, move, noCookie)).rejects.toMatchObject({
      code: "BODY_REQUIRED",
    });
    const changed = await updateReviewItem(
      ctx,
      review.code,
      first.id,
      {
        ...move,
        body: "说明",
        expectedUpdate: first.updatedAt,
      },
      noCookie,
    );
    const visual = await updateReviewItem(
      ctx,
      review.code,
      first.id,
      {
        ...shape,
        reanchor: true,
        body: "",
        expectedUpdate: changed.updatedAt,
      },
      noCookie,
    );
    await expect(
      updateReviewItem(
        ctx,
        review.code,
        first.id,
        {
          undoReanchor: true,
          expectedUpdate: visual.updatedAt,
        },
        noCookie,
      ),
    ).rejects.toMatchObject({ code: "BODY_REQUIRED" });
    const detail = await getReviewDetail(ctx, review.code, noCookie);
    expect(detail.review).toMatchObject({ items: [visual] });
  });

  it("颜色迁移覆盖撤销位置并保留其他字段，重复执行不改变结果", async () => {
    await withTransaction(async (client) => {
      await client.query(
        "CREATE TEMP TABLE report_review_items (id int, anchor_payload jsonb) ON COMMIT DROP",
      );
      await client.query(`INSERT INTO report_review_items VALUES
        (1,'{"color":"ochre","previousAnchor":{"payload":{"color":"brown"}}}'),
        (2,'{"color":"#0083FF","x":3}'),(3,'{"color":"purple"}'),(4,'{}')`);
      for (const sql of [...REVIEW_MARK_COLORS.statements, ...REVIEW_MARK_COLORS.statements])
        await client.query(sql);
      const rows = await client.query("SELECT anchor_payload FROM report_review_items ORDER BY id");
      expect(rows.rows.map((row) => row.anchor_payload)).toEqual([
        { color: "warning", previousAnchor: { payload: { color: "danger" } } },
        { color: "accent", x: 3 },
        { color: "purple" },
        {},
      ]);
    });
  });
});
