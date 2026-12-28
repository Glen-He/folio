# 汇报来源引用

**[MUST]** 复用 `workshop/design-system/` 中的 `report-ui.js` 和 `report-sources.css`。颜色、字体、圆角、操作尺寸使用[共享设计角色](ui-foundations.md)。引用回答「依据在哪里」，下载提供文件，两者分开呈现。

## 类型与标识

**[MUST]** 触发器与弹窗标题区按同一 `data-source-type` 显示图标、中文标签和标识。新增类型同步更新脚本、`report-sources.py` 的 `LABELS` / `OPEN` 和下表。

| 类型 | 标签 / 图形 | 识别与核对信息 |
| --- | --- | --- |
| `paper` | 文献 / 书本 | 沿用正文编号，保留前导零。原标题、作者、期刊、年份、DOI 或 PMID。 |
| `structure` | 结构 / 立方体 | PDB 公共编号、复合物名、方法、分辨率与年份以 RCSB 记录为准。 |
| `database` | 数据库 / 圆柱 | 可读符号、数据库、物种及可追溯的条目标识。 |
| `documentation` | 文档 / 文本页 | 工具名、适用版本、官方文档或代码仓库。 |
| `label` | 说明书 / 医疗文档 | 药品名、发布方与适用版本。 |
| `registry` | 试验登记 / 登记板 | 登记平台与公开试验编号。 |
| `announcement` | 公告 / 扬声器 | 发布方、标题和日期。 |
| `other` | 来源 / 地球 | 其余可追溯出处。 |

- **[MUST]** 只写可核实字段。定位具体证据用所引版本的图表号、章节或补充材料编号，避免依赖下载文件的 PDF 页序。多条集合标数量，单条用公共标识，避免内部流水号。
- **[SHOULD]** 支撑整节的引用放标题旁，支撑局部判断的放对应句、图注或表格旁。引用芯片保持行内基线，避免放入会拉伸子项的下载栏。

## 组件契约

- **[MUST]** 用 `button.link--reference[aria-haspopup="dialog"]` 的 `data-source-key` 对应 `template[data-report-source]` 的唯一 `id`，动态场景可按 `data-source-url` 绑定。模板提供 `data-source-type`、`data-source-id` 和 `.report-source-record`。复用原生弹窗、关闭、复制与焦点管理。外链文字不用手写箭头。
- **[MUST]** 单条记录给出可辨认的 `h3`、`.report-source-metadata` 与唯一主出口 `.report-source-primary`。复制内容与显示编号一致。论文可合并「作者与期刊」或分行展示。提供本地 PDF 时用 `data-source-pdf`，底栏依次为下载、关联外链、原始出处。
- **[MUST]** 文献编号按 DOI、PMID 排列，缺项省略。编号用正文色，旁边只放复制操作。跳转统一放底栏，每个目的地只出现一次。
- **[MUST]** 「论文网页」放在最右，优先使用已核实的 PMC 全文，其次为期刊、预印本或 DOI 入口。有 PMID 时在主操作左侧放「PubMed」，仅有文摘时将其作为唯一主操作。独立的文件和关联资料沿用原入口。
- **[MUST]** 集合用 `.report-source-collection`。每个条目提供编号、可读名称、必要条件或用途、对应原站链接。宽屏分列，窄屏换行，保证长标识和关闭入口可达。
- **[MAY]** 用 `source_card.py` 生成结构。字段数量、是否加用途说明和集合导语由证据决定。同步样式时保留作者原文，不自动重建已审阅的引用。
