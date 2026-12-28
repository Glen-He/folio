import { expect, it, vi } from "vitest";
import { extractReportText } from "./report-search";

vi.mock("./reports-db", () => ({}));
vi.mock("../storage/report-storage", () => ({}));

it("正文检索保留跨标签原文和折叠内容，跳过脚本和隐藏说明", async () => {
  async function* chunks() {
    yield "<head><title>标题</title></head><p>正文<strong>匹";
    yield "配</strong></p><script>代码</script><style>样式</style>";
    yield "<template><p>模板</p></template><span hidden>隐藏</span>";
    yield '<div aria-hidden="true"><b>装饰</b></div><p style="display: none">隐藏</p>';
    yield "<details><summary>详情</summary>A &amp; B</details>";
  }
  expect(await extractReportText(chunks())).toBe("正文匹配 详情 A & B");
});
