import { expect, it } from "vitest";
import { reportTerms, remainingTerms } from "./report-query";
const card = {
  date: "2026-12-25",
  title: "年度总结",
  desc: "本月进展",
  keywords: ["ABC"],
  tag: "组会",
};
it("组合检索忽略大小写和重复词，只把未命中的词交给正文检索", () => {
  expect(reportTerms("  ABC  abc\n总结 ")).toEqual(["abc", "总结"]);
  expect(remainingTerms(card, "2026年12月25日 组会 总结 ABC 新结果")).toEqual([
    "新结果",
  ]);
});
it("中文日期按完整年月日匹配", () => {
  expect(remainingTerms(card, "12月 25号 2月 5日 2025年")).toEqual([
    "2月",
    "5日",
    "2025年",
  ]);
});
