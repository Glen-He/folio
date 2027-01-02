import { describe, expect, it } from "vitest";
import {
  describeShapesLabel,
  isReadingPosition,
  REVIEW_DISPLAY_COLORS,
  REVIEW_MARK_COLORS,
  sanitizeContainerFingerprint,
  sanitizeReviewAnchor,
  sanitizeReviewColor,
  sanitizeVectorShape,
} from "./report-review-protocol";

import {parseReviewIframeMessage} from "./review-event";

describe("report-review-protocol", () => {
  it("只交付已规范化的锚点，拒绝缺字段或错误类型的交互消息",()=>{
    const parse=(data:object)=>parseReviewIframeMessage({...data,bridgeToken:"test"},"test");
    expect(parse({type:"select-item"})).toBeNull();
    expect(parse({type:"select-shape",targetKind:"item",itemId:null,shapeIndex:0})).toBeNull();
    expect(parse({type:"anchor-status",matchedIds:[],orphanedIds:12})).toBeNull();
    expect(parse({type:"anchor-status",matchedIds:[1],orphanedIds:[]})).toBeNull();
    expect(parse({type:"propose-anchor",anchor:{anchorType:"section",anchorPayload:{sectionTitle:"  标题 ",sectionIndex:1,extra:42}}})).toEqual({
      type:"propose-anchor",anchor:{anchorType:"section",anchorPayload:{sectionTitle:"标题",sectionIndex:1,elementId:""}}
    });
  });
  it("回顶开关只接受当前文档的布尔值", () => {
    const event = { type: "back-to-top-visibility", bridgeToken: "current", visible: false };
    expect(parseReviewIframeMessage(event, "current")).not.toBeNull();
    expect(parseReviewIframeMessage({ ...event, visible: true }, "current")).not.toBeNull();
    expect(parseReviewIframeMessage(event, "other")).toBeNull();
    expect(parseReviewIframeMessage({ ...event, visible: 1 }, "current")).toBeNull();
  });

  it("本机进度和跨窗口位置共用坐标、状态与搜索词限制", () => {
    const pos = { y: 120, sectionIndex: 0, offset: -24, searches: ["样本"] };
    expect(isReadingPosition(pos)).toBe(true);
    for (const patch of [
      { y: -1 }, { y: 1e7 }, { offset: Infinity }, { sectionIndex: 0.5 },
      { state: "x".repeat(2401) }, { searches: [1] },
      { searches: Array(33).fill("") }, { searches: ["x".repeat(241)] },
    ]) {
      expect(isReadingPosition({ ...pos, ...patch })).toBe(false);
    }
  });

  it("只为有效相机快照保存模式和视图定位信息", () => {
    const camera = {
      cameraView: [0, 1, 2, 80, 0, 0, 0, 1],
      viewerId: "right",
      viewerIndex: 1,
      cameraMode: "1",
    };
    expect(sanitizeContainerFingerprint(camera)).toMatchObject(camera);
    expect(
      sanitizeContainerFingerprint({ ...camera, viewerIndex: -1 }).viewerIndex,
    ).toBeUndefined();
    expect(
      sanitizeContainerFingerprint({ ...camera, cameraView: [] }).cameraMode,
    ).toBeUndefined();
    expect(
      sanitizeContainerFingerprint({ cameraView: camera.cameraView })
        .cameraView,
    ).toEqual(camera.cameraView);
  });

  it("七种标注色与两种状态色各自独立，编号和标注线共用色值", () => {
    expect(Object.keys(REVIEW_MARK_COLORS)).toHaveLength(7);
    expect(REVIEW_MARK_COLORS.danger).toBe("#ff3b30");
    expect(REVIEW_DISPLAY_COLORS).toMatchObject(REVIEW_MARK_COLORS);
    const colors = Object.values(REVIEW_DISPLAY_COLORS);
    expect(new Set(colors).size).toBe(9);
    for (const hex of colors) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("支持跨卡片与页边扩展坐标，同时拒绝过小或畸形坐标", () => {
    expect(
      sanitizeVectorShape({ kind: "rect", x: -0.15, y: 0.1, w: 1.25, h: 0.4 }),
    ).toEqual({ kind: "rect", x: -0.15, y: 0.1, w: 1.25, h: 0.4 });
    expect(
      sanitizeVectorShape({ kind: "rect", x: -9, y: 9, w: 8, h: 0.2 }),
    ).toEqual({ kind: "rect", x: -2, y: 3, w: 4, h: 0.2 });
    expect(
      sanitizeVectorShape({ kind: "rect", x: 0.1, y: 0.1, w: 0.00005, h: 0.2 }),
    ).toBeNull();
    expect(
      sanitizeVectorShape({
        kind: "arrow",
        x1: 0.2,
        y1: 0.2,
        x2: 0.20001,
        y2: 0.20001,
      }),
    ).toBeNull();
    expect(
      sanitizeVectorShape({
        kind: "arrow",
        x1: -0.1,
        y1: 0.2,
        x2: 1.15,
        y2: 0.5,
      }),
    ).toEqual({ kind: "arrow", x1: -0.1, y1: 0.2, x2: 1.15, y2: 0.5 });
    expect(sanitizeVectorShape({ kind: "pin", x: 0.5, y: 0.5 })).toEqual({
      kind: "pin",
      x: 0.5,
      y: 0.5,
    });

    const longPoints = Array.from({ length: 160 }, (_, i) => [i / 200, 0.5]);
    const freehand = sanitizeVectorShape({
      kind: "freehand",
      points: longPoints,
    });
    expect(freehand?.kind).toBe("freehand");
    if (freehand?.kind === "freehand") {
      expect(freehand.points.length).toBe(120);
    }
  });

  it("校验四类审阅锚点并拒绝非法输入", () => {
    const shapeAnchor = sanitizeReviewAnchor("annotation_shape", {
      color: "accent",
      container: {
        sectionTitle: "候选筛选",
        sectionIndex: 1,
        containerTag: "CANVAS",
        label: "3D / 画布视图",
      },
      shapes: [
        { kind: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.25 },
        { kind: "arrow", x1: 0.5, y1: 0.5, x2: 0.8, y2: 0.7 },
      ],
    });
    expect(shapeAnchor?.anchorType).toBe("annotation_shape");
    if (shapeAnchor?.anchorType === "annotation_shape") {
      expect(shapeAnchor.anchorPayload.color).toBe("accent");
      expect(shapeAnchor.anchorPayload.container.containerTag).toBe("canvas");
      expect(shapeAnchor.anchorPayload.shapes).toHaveLength(2);
    }

    expect(sanitizeReviewAnchor("annotation_shape", { shapes: [] })).toBeNull();
    expect(sanitizeReviewAnchor("text_quote", { exact: "   " })).toBeNull();

    const quote = sanitizeReviewAnchor("text_quote", {
      exact: "SPR 实测 Kd = 12 nM",
      prefix: "人源 BCL-xL 单循环",
      suffix: "（文献 53）",
      sectionTitle: "入选依据",
      sectionIndex: 2,
    });
    expect(quote?.anchorType).toBe("text_quote");

    expect(sanitizeReviewAnchor("document", {})).toEqual({
      anchorType: "document",
      anchorPayload: {},
    });
  });

  it("严格校验 bridgeToken 与消息事件类型", () => {
    const token = "T".repeat(43);
    expect(
      parseReviewIframeMessage({ bridgeToken: token, type: "ready" }, token),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage({ bridgeToken: "wrong", type: "ready" }, token),
    ).toBeNull();
    expect(
      parseReviewIframeMessage({ bridgeToken: token, type: "evil-action" }, token),
    ).toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "shortcut", action: "undo" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "shortcut", action: "drop-db" },
        token,
      ),
    ).toBeNull();
    expect(
      parseReviewIframeMessage(
        {
          bridgeToken: token,
          type: "select-shape",
          targetKind: "draft",
          itemId: null,
          shapeIndex: 1,
        },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "pan-x", deltaX: 48 },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "pan-x", deltaX: Number.NaN },
        token,
      ),
    ).toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "reveal-x", x: 960 },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "hover-item", itemId: "item-1" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "hover-item", itemId: null },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "draft-body-change", body: "修正视角" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        {
          bridgeToken: token,
          type: "draft-body-change",
          body: "a".repeat(3000),
        },
        token,
      ),
    ).toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "submit-draft" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "cancel-draft" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "edit-item", itemId: "item-1" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "shortcut", action: "next-item" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "shortcut", action: "toggle-collapse" },
        token,
      ),
    ).not.toBeNull();
    expect(
      parseReviewIframeMessage(
        { bridgeToken: token, type: "shortcut", action: "nudge:right-lg" },
        token,
      ),
    ).not.toBeNull();
  });

  it("保留合法的 3Dmol 相机视角与分页状态并过滤畸形快照", () => {
    const valid = sanitizeReviewAnchor("annotation_shape", {
      color: "#0071e3",
      container: {
        sectionTitle: "3D 结构比较",
        sectionIndex: 2,
        containerTag: "__card__",
        cameraView: [1.23456, -2.5, 3, 120, 0.1, 0.2, 0.3, 0.9],
        pageNumber: 3,
        pagerIndex: 0,
        nearbyText: "  9MAP_B · SPR Kᴅ 0.345 nM  ",
      },
      shapes: [{ kind: "arrow", x1: 0.2, y1: 0.2, x2: 0.6, y2: 0.4 }],
    });
    expect(valid?.anchorType).toBe("annotation_shape");
    if (valid?.anchorType === "annotation_shape") {
      expect(valid.anchorPayload.container.cameraView).toEqual([
        1.2346, -2.5, 3, 120, 0.1, 0.2, 0.3, 0.9,
      ]);
      expect(valid.anchorPayload.container.pageNumber).toBe(3);
      expect(valid.anchorPayload.container.pagerIndex).toBe(0);
      expect(valid.anchorPayload.container.nearbyText).toBe(
        "9MAP_B · SPR Kᴅ 0.345 nM",
      );
    }

    const malformed = sanitizeReviewAnchor("annotation_shape", {
      container: {
        containerTag: "__card__",
        cameraView: [1, 2, 3],
        pageNumber: -5,
      },
      shapes: [{ kind: "pin", x: 0.5, y: 0.5 }],
    });
    if (malformed?.anchorType === "annotation_shape") {
      expect(malformed.anchorPayload.container.cameraView).toBeUndefined();
      expect(malformed.anchorPayload.container.pageNumber).toBeUndefined();
    }
  });

  it("新批注只接受色板里的颜色，无法选用状态色", () => {
    for (const key of Object.keys(REVIEW_MARK_COLORS)) {
      expect(sanitizeReviewColor(key)).toBe(key);
    }
    for (const key of ["#AF52DE", "success", "resolved", "wontfix", "toString"]) {
      expect(sanitizeReviewColor(key)).toBe("danger");
    }
  });

  it("生成简洁的图形摘要文案", () => {
    expect(
      describeShapesLabel([{ kind: "rect", x: 0, y: 0, w: 0.2, h: 0.2 }]),
    ).toBe("方框");
    expect(
      describeShapesLabel([
        { kind: "ellipse", x: 0, y: 0, w: 0.2, h: 0.2 },
        { kind: "arrow", x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.5 },
      ]),
    ).toBe("圆圈+箭头（2 处）");
  });
});
