import { describe, expect, it } from "vitest";
import {
  formatReviewMarkdown,
  formatReviewForAI,
  formatReviewReceipt,
  formatSingleItemMarkdown,
  itemHasCameraView,
} from "./review-export";
import { initialQuery, selectReviewItems } from "./review-selection";
import type { ReviewItemView } from "./review-types";

const sampleItems: ReviewItemView[] = [
  {
    id: "i1",
    reviewId: "r1",
    pinNumber: 1,
    anchorType: "annotation_shape",
    anchorPayload: {
      color: "danger",
      container: {
        sectionTitle: "候选结构展示",
        sectionIndex: 0,
        containerTag: "canvas",
        containerClass: "viewer-canvas",
        containerIndex: 0,
        elementId: "",
        detailsSummary: "",
        rowKey: "",
        label: "3D / 画布视图",
        pageNumber: 2,
        nearbyText: "9MAP_B · SPR Kᴅ 0.345 nM",
      },
      shapes: [{ kind: "arrow", x1: 0.2, y1: 0.2, x2: 0.6, y2: 0.5 }],
    },
    category: "question",
    body: "这里二硫键角度是否遮挡结合口袋？",
    resolution: "open",
    resolvedAt: null,
    versionNumber: 1,
    snapshotId: "abcd1234",
    createdByRole: "reviewer",
    createdByName: "陈明",
    createdAt: "2026-12-25T08:00:00.000Z",
    updatedAt: "2026-12-25T08:00:00.000Z",
    replies: [
      {
        id: "rep1",
        itemId: "i1",
        authorRole: "owner",
        authorName: "李白",
        body: "下版把默认视角再左旋 20 度。",
        createdAt: "2026-12-25T08:10:00.000Z",
        updatedAt: "2026-12-25T08:10:00.000Z",
      },
    ],
  },
  {
    id: "i2",
    reviewId: "r1",
    pinNumber: 2,
    anchorType: "text_quote",
    anchorPayload: {
      color: "accent",
      exact: "11 条 promising",
      prefix: "MD 筛选：",
      suffix: "+ 1 条 uncertain",
      sectionTitle: "核心结论",
      sectionIndex: 1,
      detailsSummary: "",
    },
    category: "suggestion",
    body: "补充一句与 WT 的对比口径。",
    resolution: "resolved",
    resolvedAt: "2026-12-25T08:15:00.000Z",
    versionNumber: 1,
    snapshotId: "abcd1234",
    createdByRole: "reviewer",
    createdByName: "陈明",
    createdAt: "2026-12-25T08:05:00.000Z",
    updatedAt: "2026-12-25T08:15:00.000Z",
    replies: [],
  },
];

describe("review-export", () => {
  it("导出结构化 Markdown 修订清单并支持仅导出待处理项", () => {
    const openMd = formatReviewMarkdown({
      reportTitle: "P15 候选筛选结果",
      reviewTitle: "陈明",
      verdict: "changes_requested",
      summary: "整体清晰，补两处图注即可定稿。",
      items: sampleItems,
      onlyOpen: true,
    });
    expect(openMd).toContain("# 审阅修订清单 · P15 候选筛选结果");
    expect(openMd).toContain("需修订复核");
    expect(openMd).toContain("## 候选结构展示");
    expect(openMd).toContain("### #1 · 待处理");
    expect(openMd).toContain("- 位置：箭头（第 2 页）");
    expect(openMd).toContain("- 指向附近：9MAP_B · SPR Kᴅ 0.345 nM");
    expect(openMd).toContain("李白：下版把默认视角再左旋 20 度。");
    expect(openMd).not.toContain("疑问核实");
    expect(openMd).not.toContain("修改建议");
    expect(openMd).not.toContain("作者：");
    expect(openMd).not.toContain("（v1）");
    expect(openMd).not.toContain("#2 ·");

    const allMd = formatReviewMarkdown({
      reportTitle: "P15 候选筛选结果",
      reviewTitle: "陈明",
      items: [
        ...sampleItems,
        {
          ...sampleItems[0]!,
          id: "i3",
          pinNumber: 3,
          body: "",
          replies: [],
        },
      ],
      onlyOpen: false,
    });
    expect(allMd).toContain("引用：「11 条 promising」");
    expect(allMd).toContain("### #3 · 待处理");
    expect(allMd).not.toContain("仅图形标记，无附加文字");
  });

  it("支持导出单条批注的结构化上下文并识别 3D 视角快照", () => {
    const withCam: ReviewItemView = {
      ...sampleItems[0]!,
      anchorPayload: {
        ...(sampleItems[0]!.anchorPayload as Extract<
          ReviewItemView["anchorPayload"],
          { container: unknown }
        >),
        container: {
          ...(
            sampleItems[0]!.anchorPayload as Extract<
              ReviewItemView["anchorPayload"],
              { container: { sectionTitle: string } }
            >
          ).container,
          detailsSummary: "9MAP_B 复合物预览",
          cameraView: [0, 0, 0, 10, 0, 0, 0, 1],
        },
      },
    };
    expect(itemHasCameraView(withCam)).toBe(true);
    expect(itemHasCameraView(sampleItems[1]!)).toBe(false);

    const single = formatSingleItemMarkdown({
      reportTitle: "P15 候选筛选结果",
      reviewTitle: "陈明",
      item: withCam,
    });
    expect(single).toContain(
      "### 修订项 #1 · 待处理（P15 候选筛选结果 / 陈明）",
    );
    expect(single).toContain("- 章节：候选结构展示");
    expect(single).toContain("- 位置：箭头（第 2 页 · 9MAP_B 复合物预览）");
    expect(single).toContain("- 3D 视角：已记录 3D 结构视角快照");
    expect(single).toContain("- 指向附近：9MAP_B · SPR Kᴅ 0.345 nM");
    expect(single).toContain("- 意见：这里二硫键角度是否遮挡结合口袋？");
    expect(single).toContain("  - 李白：下版把默认视角再左旋 20 度。");
  });

  it("生成简洁微信 / 飞书审阅回复摘要", () => {
    const receipt = formatReviewReceipt({
      reportTitle: "P15 候选筛选结果",
      reviewTitle: "陈明",
      reviewUrl: "https://surge.example/share/abc12345?r=k9m2p7q4",
      items: sampleItems,
    });
    expect(receipt).toContain("共 2 条批注，已解决 1 条，待确认 1 条");
    expect(receipt).toContain(
      "https://surge.example/share/abc12345?r=k9m2p7q4",
    );
  });
});

it("按章节、回复和版本过滤，排序不改变编号，暂不调整单列", () => {
  const old = { ...sampleItems[0]!, pinNumber: 3 };
  const fresh = {
    ...sampleItems[1]!,
    resolution: "open" as const,
    versionNumber: 2,
  };
  const deferred = {
    ...sampleItems[1]!,
    resolution: "wontfix" as const,
    pinNumber: 4,
  };
  const items = [fresh, old, deferred];
  const query = initialQuery(true);
  expect(selectReviewItems(items, query, "open", 2)).toEqual([old, fresh]);
  expect(selectReviewItems(items, initialQuery(false), "open", 2)).toEqual([
    fresh,
    old,
  ]);
  expect(
    selectReviewItems(items, { ...query, previous: true }, "all", 2),
  ).toEqual([old]);
  expect(
    selectReviewItems(items, { ...query, text: "下版" }, "all", 2),
  ).toEqual([old]);
  expect(
    selectReviewItems(items, { ...query, section: "核心结论" }, "wontfix", 2),
  ).toEqual([deferred]);
  expect(selectReviewItems(items, query, "resolved", 2)).toEqual([]);
  const receipt = formatReviewReceipt({
    items,
    reportTitle: "汇报",
    reviewTitle: "反馈",
    reviewUrl: "/review",
  });
  expect(receipt).toContain("已解决 0 条，暂不调整 1 条");
  const md = formatReviewForAI("汇报", "反馈", 2, items);
  expect(md).toContain("快照 abcd1234");
  expect(md).toContain("相对坐标");
  expect(md).toContain("李白");
  expect(md).not.toContain("#4");
  expect(md).not.toContain("data:image");
});
