import { expect, it, vi } from "vitest";
import { extractReportIndex, matchReport } from "./report-search";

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
  expect((await extractReportIndex(chunks())).body).toBe("正文匹配 详情 A & B");
});

it("来源匹配标题与标识，忽略模板脚本，保留正文序号", async () => {
  async function* chunks() {
    yield '<p>Alpha</p><template id="ref-1" data-report-source><h3>Alpha Beta</h3><div>10.1000/';
    yield "xyz</div><script>private</script><div>PMID 1234567</div></template><p>Alpha</p>";
  }
  const { body, sources } = await extractReportIndex(chunks());
  expect(body).toBe("Alpha Alpha");
  for (const t of ["alpha beta", "10.1000/xyz", "1234567"])
    expect(matchReport(body, sources, [t], [])[0].sourceId).toBe("ref-1");
  expect(matchReport(body, sources, ["private"], [])).toEqual([]);
  expect(
    matchReport(body, sources, ["alpha"], []).map((x) => x.sourceId),
  ).toEqual([undefined, "ref-1", undefined]);
});

it("动态条目的完整编号优先，定位键与正文序号相互独立", async () => {
  async function* chunks() {
    yield '<p>AA12</p><template id="entry-1" data-report-entry data-source-id="AA120">示例</template>';
    yield '<template id="entry-2" data-report-entry data-source-id="AA12_B" data-name="记录">备注</template>';
  }
  const { body, sources } = await extractReportIndex(chunks());
  expect(body).toBe("AA12");
  expect(
    matchReport(body, sources, ["aa12"], []).map((m) => m.entryId),
  ).toEqual(["entry-2", "entry-1", undefined]);
  expect(matchReport(body, sources, ["备注"], [])[0].entryId).toBe("entry-2");
});
