# 汇报同步、本地打包、上传台账与线上发布规范

适用范围覆盖 Mac 与 zjpt 的 `workshop/**` 汇报同步、`report.zip` 重建、Mac 本地上传台账 `workshop/upload.sqlite` 以及 Orion 线上汇报发布。上传台账保存在 Mac 本地（SQLite，不参与两端同步，不提供 Markdown 只读视图），用于核对线上项目状态与 slug 归属。

Mac 和 zjpt 的汇报工作区均为各自 Folio 代码检出目录下的 `workshop/`。

---

## 一、工作区同步与打包

- **[MUST] 汇报同步由 Mac 发起**
  - **Mac → zjpt**。Mac 完成汇报修改并重建 ZIP 后，将本次修改涉及的汇报源文件和运行资源同步到 zjpt。
  - **zjpt → Mac**。zjpt 完成修改和重打包后，工作区改动留在 zjpt。用户明确要求同步时，由 Mac 连接 zjpt 并拉取指定汇报。
  - 同步排除 `report.zip`、`workshop/upload.sqlite`、`workshop/upload-ledger.py` 和 `.local/`。两端各自修改过同一汇报时，先比对差异再合并，避免覆盖未同步的修改。

- **[MUST] 汇报变更与打包同时完成**
  - 任一端修改汇报后，先更新受影响的运行文件，再按运行文件清单在修改端重建该份汇报的 `report.zip`，无需等到上线。
  - 同步汇报后，接收端用同步后的文件重新生成对应的 `report.zip`。
  - 两端均须核对 ZIP CRC、条目清单及全部条目的 SHA-256，确认与各自工作区的运行文件一致后再替换旧包。同步完成时，两端受影响汇报的条目清单及内容 SHA-256 须一致。
- **[MUST] 上传包在 Mac 重新生成**。发布前按运行文件清单重建 `report.zip` 并完成上述校验。包内须自包含汇报运行的全部相对路径依赖（含 `./assets/echarts.min.js` 及配套 `echarts.min.js.LICENSE.txt`、`echarts.min.js.NOTICE.txt`、3Dmol 及其 LICENSE、离线数据 `.js` 模块等），排除 `source/`、隐藏文件与历史打包产物；严禁任何入口或附页 HTML 引用已下线的 `/platform/` 路径（服务端上传校验会扫描全部 HTML 并直接拦截）。
- **[MUST] 压缩包硬限额**：ZIP ≤ `50 MB`，解压后 ≤ `100 MB`，文件数 ≤ `50`，目录深度 ≤ `5`（仅含必要文件项，主入口为根目录 `report.html`）。
- **[MUST] 快照版本标识（最新快照机制）**：服务端与 Mac 端均不保留历史文件版本。新建（`POST`）与存量汇报首次按快照流程替换文件（`PATCH` 携带 `file`）均建立 `v1`，后续替换文件逐次递增版本号，仅改元信息时保持版本号。每次发布文件时分配全局唯一的 Git 风格短十六进制 `snapshotId` 并写入规范化文件树 `contentSha256`。API 响应返回 `{ ok: true, slug, writeVersion, versionNumber, snapshotId, contentSha256 }`。分享链接与分享面板下载的离线 ZIP 实时流式打包当前最新目录，命名为 `{当前最新标题}_v{versionNumber}.zip` 并附带平台保留快照清单 `report-snapshot.json`（含 `schemaVersion / title / slug / version / snapshotId / contentSha256 / publishedAt`，不与网页自带的 `manifest.json` 冲突）。

---

## 二、Orion 线上汇报发布

- **[MUST] 线上汇报只通过平台 API 发布**。用户明确要求上线后，由 Mac 提交校验通过的 ZIP。汇报编辑和 zjpt 工作区同步均独立于线上发布。

API 基址为当前实例的 `/api/v1/reports`，通过 `Authorization: Bearer <API 令牌>` 认证。部署地址和令牌从本地配置读取。

- **[MUST] 新建走 `POST`，更新走 `PATCH`**：
  - 新项目一律 `POST /api/v1/reports` 获取新 `slug`；**仅当明确更新同一既有项目时**才允许 `PATCH /api/v1/reports/{slug}`（PATCH 会无确认整体替换目标项目文件与元数据）。
  - 上传前必须先查本地台账 `workshop/upload.sqlite` 的 `reports` 表核对 `slug` 与路径归属（命令见第五节，按 `slug` 唯一约束防错）；禁止复用 `.local/deploy.env` 里残留的旧 slug 给其他报告做 PATCH。
- **[MUST]** 每次独立发布生成 UUID，随 `Idempotency-Key` 提交。回执至少保留 7 天。结果未确认时，在此期间沿用编号、版本、目标与内容重试，超期先核对线上结果。收到 409 时核对编号与内容。
- **[MUST]** 更新前通过 `GET /api/v1/reports/{slug}` 核对标题、快照并保存 `writeVersion`。用带双引号的原值提交 `If-Match`。缺少有效版本返回 428，版本冲突返回 412，核对差异后重新编辑。禁止自动获取最新版本覆盖他人修改。
- **[MUST] 六字段一次填全，`<title>` 字面一致**：每次 POST/PATCH 必须随文件一次提交 `title`、`date`、`tag`、`tagColor`、`description`、`keywords`，禁止留空或套模板；`title` 与 HTML `<title>` 字面完全一致（平台硬上限 ≤ 20 计权长度，全角 1 / 半角 0.5；项目命名口径更严，必须大于 10、小于 16，见第四节）。

| 字段 | 限制与约束 |
|---|---|
| `title` | 必填，平台上限 ≤ 20 字（全角 1 / 半角 0.5），项目口径 > 10 且 < 16，与 `<title>` 完全一致 |
| `date` | 必填，`YYYY-MM-DD` |
| `tag` | ≤ 6 字，只能是靶点或项目名（见下方标签维度约定） |
| `tagColor` | 只能取色板标识：`#FEE2E2` 红、`#FFEDD5` 橙、`#FEF3C7` 黄、`#DCFCE7` 绿、`#DBEAFE` 蓝、`#F3E8FF` 紫、`#F3E8DD` 青绿。平台按标识显示标签色，上传和台账保留原标识。显式传入空值或非法颜色时拒绝写入。 |
| `description` | ≤ 200 字，实质概括本份报告核心内容 |
| `keywords` | ≤ 50 字，逗号分隔核心关键词 |

- **[MUST] 标签维度统一为靶点 / 项目名**：`tag` 一律使用靶点或项目代号（如 `ActRII`、`MMP`、`MC1R`、`KTTKS`、`P15`、`ADMET`、`多肽模型`、`PPI 模型`），禁止使用主题或方法类名称（如「模型评估」「环肽微调」「调研」「综述」）。同一研究线的多份汇报必须复用同一 `tag` 与 `tagColor`；新增研究线时先在台账 `research_lines` 登记，再在后续汇报中沿用。标签口径与标题、简介、关键词必须自洽（例如标题写「多肽与环肽模型微调」时，标签不得只写「环肽微调」）。

---

## 三、上传流程与脚本约束

1. **打包**：`report.zip`，zip 根含 `report.html`（+ `data.json.js` / `assets/echarts.min.js` / `assets` 等被页面引用的全部自包含文件）；排除 `source/`、`.DS_Store` 与历史打包产物。Mac 与 zjpt 的工作区同步和重打包按第一节执行。用户要求发布时，在 Mac 重建上传包，校验 ZIP CRC、条目清单及全部条目的 SHA-256，然后通过平台 API 上传（记录返回的 `versionNumber`、`snapshotId` 与 `contentSha256`）。
2. **判定动作**：新建走 `POST /api/v1/reports`，更新走 `PATCH`。**PATCH 前必须查本地台账（第五节）确认目标 slug 归属**——PATCH 没有确认机制，传错 slug 会直接覆盖线上另一个报告。
3. 按第四节规则生成元数据，需要研究线信息时查第五节 `research_lines` 表。
4. 上传。
5. **验证两步**：报告 URL 返回 200 且内容正确；项目卡片标题/标签/颜色渲染无误。两项均通过才视为发布完成。
6. **台账落库**：按第五节写入 `workshop/upload.sqlite`：更新 `reports` 当前元数据与快照信息，并追加 `publish_events` 事件记录；失败也要记（`result='failed'`，备注写原因与回滚）。

### 报告 HTML 脚本与离线数据加载规范

- **[MUST] 第三方库全部自包含**：ECharts 等第三方库从 `workshop/design-system/vendor/` 复制 `echarts.min.js` 及 Apache 2.0 配套文件 `echarts.min.js.LICENSE.txt`、`echarts.min.js.NOTICE.txt` 到汇报目录 `./assets/`，HTML 以 `<script defer src="./assets/echarts.min.js"></script>` 相对路径引用并随包上传；严禁任何入口或附页 HTML 引用已下线的 `/platform/`（上传接口会扫描全部 HTML 并直接拒绝）或外站 CDN。
- **[MUST] 禁止 `document.write` 注入脚本、CDN 加载依赖、硬编码环境域名**；运行时大数据集通过按需 `<script>` 加载 `.json.js`（gzip+base64 + `DecompressionStream('gzip')`），禁止在 `file://` 下会触发 CORS 拦截的本地 `fetch()`。
- **[MUST] 外部大 JS 不在 head 同步阻塞 HTML 解析**：ECharts 与业务脚本均加 `defer`；图表初始化在 `DOMContentLoaded` 后执行并检查 `window.echarts`，缺失时显示图表错误态。
- **[SHOULD] 3Dmol 等非首屏库优先 lazy load**（`IntersectionObserver`，滚动临近可视区再加载），不随首屏加载。
- **[MUST] 本地验收须同时覆盖本地 HTTP 预览与直接双击 `file://` 打开**，确保从分享端下载的离线 ZIP 解压后双击 `report.html` 完整可用。

---

## 四、元数据生成规则

**总原则：各字段须按以下规则编写，不得照搬旧报告或随意发挥。同一实体在任何报告里的表示必须字面一致。**

### 标题（大于 10、小于 16 字）

- **[MUST] 句式固定**：`<研究对象> <做了什么>`。
  - 研究对象 = 报告核心实体的最短稳定称呼（肽名 / 靶点名 / 体系名 / 数据集名）。
  - 做了什么 = 一句话说明本篇的产出（分析、对比、筛选、验证……），用动词性短语收尾。
  - 无书名号、无冒号、无「报告」类后缀；项目代号换成描述性中文。
  - 按计权长度控制：必须**大于 10、小于 16**（全角 1、半角 0.5）。不足 10 字补充稳定的研究对象或产出修饰语，超过 16 字砍修饰词，不缩字号硬塞。
- **[MUST] 标题必须与 HTML `<title>` 字面完全一致**：以上传标题为准，修改任一处时必须同步修改另一处；历史不一致以台账 `reports.title` 登记的线上标题为准修正 HTML。

### 标签（2–6 字）与颜色

标签标识研究线（即会持续产出多份报告的具体对象，如某条肽、靶点体系或方法系列），而非「综述」「预研」「复盘」等报告类型。

1. **[MUST] 先查台账 `research_lines`**：属于已有研究线时，须原样沿用既有标签与颜色，避免命名不一致。
2. **[MUST] 不属于任何已有线** → 新建：
   - 标签 = 研究线短名，优先取实体名（如肽名、靶点名），2–6 字；
   - 颜色 = 从未用色中取与已用色**区分度最大**的一个（色轮对角 > 邻近色相；色板见 `src/features/reports/tag-colors.ts`，共 7 色）；
   - **先在台账 `research_lines` 登记，再上传**。
3. 颜色一经分配永久锁定；同一研究线的所有报告同标签同色（数据库联合外键强制）。
4. 宁可新建研究线，也不得将报告强行归入无关研究线。
5. 7 色用尽后：允许同色相降饱和复用，条件是肉眼仍可区分。

### 简介（60–100 字）

- **[MUST] 固定 2 句**：第 1 句本篇做了什么，第 2 句结果 / 当前状态。
- 不以「本报告」「本文」开头（卡片本身就是报告）。
- 不写免责声明和科学边界。

### 关键词（固定 5 个）

- **[MUST] 顺序**：**研究对象 → 方法技术 → 关键指标 → 体系条件 → 应用方向**。
- **[MUST] 每个关键词 2–6 字**，以 `, `（逗号 + 空格）分隔，不与标题整句重复。

### 字数计权

全角字 1、半角字 0.5，超出上限会在表单报错——按此口径预估。

---

## 五、上传台账（SQLite）

- **[MUST] 唯一事实源为 `workshop/upload.sqlite`**：Mac 本地数据库，被 `.gitignore` 忽略、不参与两端同步，不生成 Markdown 只读视图。禁止另建 Markdown 台账，禁止手写与其并行的状态副本。
- **[MUST] 结构与约束由数据库强制**：外键开启后写入；`reports.slug` 唯一，`reports(path)` 归属现行报告，`(tag, tag_color)` 联合外键引用 `research_lines(tag, color)`，色板、时间格式、动作与结果枚举均由 `CHECK` 约束。
- **[MUST] 写入方式**：通过 `workshop/upload-ledger.py` 写入，或使用 `sqlite3` 直接执行带校验的 SQL；禁止绕过约束关闭外键批量手改。
- **[MUST] 每次 POST / PATCH 都必须落库**：更新 `reports` 的六字段当前值，以及 API 返回的 `version` / `snapshot_id` / `content_sha256`；在 `publish_events` 追加事件（`at` 为 `YYYY-MM-DD HH:MM`，`action` 为 `POST` / `PATCH` / `SNAPSHOT`，`result` 为 `ok` / `failed`）。事件只记录本次操作事实与变化，不重复抄写未变六字段；要查当前元数据看 `reports`，历史元数据变更在 `action_detail` / `note` 中记述。`SNAPSHOT` 仅用于补记既有线上快照。历史记录已按此口径整理：仅保留能归属到现行报告的单报告线上事件，早期合并批量记录与无法规范化的条目已舍弃。

### 数据库结构

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE research_lines (
  tag          TEXT PRIMARY KEY CHECK (length(tag) BETWEEN 2 AND 6),
  line         TEXT NOT NULL,
  color        TEXT NOT NULL CHECK (color IN ('#FEE2E2','#FFEDD5','#FEF3C7','#DCFCE7','#DBEAFE','#F3E8FF','#F3E8DD')),
  first_online TEXT NOT NULL CHECK (first_online GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  UNIQUE (tag, color)
);

CREATE TABLE reports (
  path           TEXT PRIMARY KEY CHECK (path GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]/report-[0-9][0-9]'),
  slug           TEXT NOT NULL UNIQUE CHECK (length(slug) = 10 AND slug GLOB 'r_[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  title          TEXT NOT NULL CHECK (length(title) > 0),
  tag            TEXT NOT NULL,
  tag_color      TEXT NOT NULL,
  description    TEXT NOT NULL CHECK (length(description) <= 200),
  keywords       TEXT NOT NULL CHECK (length(keywords) <= 50),
  version        INTEGER CHECK (version IS NULL OR version >= 1),
  snapshot_id    TEXT,
  content_sha256 TEXT,
  status         TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online','offline')),
  FOREIGN KEY (tag, tag_color) REFERENCES research_lines(tag, color)
);

CREATE TABLE publish_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  at             TEXT NOT NULL CHECK (at GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]'),
  action         TEXT NOT NULL CHECK (action IN ('POST','PATCH','SNAPSHOT')),
  action_detail  TEXT,
  env            TEXT NOT NULL DEFAULT '线上' CHECK (env IN ('线上','本地')),
  report_path    TEXT NOT NULL REFERENCES reports(path),
  slug           TEXT NOT NULL,
  version        INTEGER CHECK (version IS NULL OR version >= 1),
  snapshot_id    TEXT,
  content_sha256 TEXT,
  package_info   TEXT,
  changed        TEXT,
  verification   TEXT,
  result         TEXT NOT NULL DEFAULT 'ok' CHECK (result IN ('ok','failed')),
  note           TEXT
);
CREATE INDEX idx_publish_events_report ON publish_events(report_path, at);
CREATE INDEX idx_publish_events_slug ON publish_events(slug);
```

### 查询命令

```bash
# 上传前查归属（slug / 路径 / 标题，输出当前状态与最近事件）
python3 workshop/upload-ledger.py find r_f866c4cd
python3 workshop/upload-ledger.py find 2026-11-27/report-01

# 按研究线列报告、列研究线
python3 workshop/upload-ledger.py ls --tag ActRII
python3 workshop/upload-ledger.py lines

# 直接查某报告完整发布史
sqlite3 workshop/upload.sqlite "SELECT at, action, action_detail, version, snapshot_id, result, note
  FROM publish_events WHERE report_path='2026-12-07/report-01' ORDER BY at DESC;"
```

### 写入命令

```bash
# 登记新研究线（新线先登记再上传；颜色取色板值，标签 2–6 字）
python3 workshop/upload-ledger.py add-line --tag ActRII \
  --line 'ActRII 受体背景、多肽作用机制与环肽筛选（受体 A/B）' --color '#DBEAFE' --first-online 2026-11-06

# 登记或更新报告当前元信息（六字段一次写全；新报告 POST 成功后附带 v1 的三项快照信息）
python3 workshop/upload-ledger.py upsert-report --path 2026-12-07/report-01 --slug r_753b09e0 \
  --title '自有实验数据微调多肽模型调研' --tag 多肽模型 \
  --description '…' --keywords '多肽模型, 模型微调, 数据规模, 湿实验, 效果对照' \
  --version 4 --snapshot 9d726a93 --sha <64 位小写十六进制>

# 追加上传事件（带版本号时须同时给 snapshot 与 sha；同步更新 reports 当前快照；仅元信息变更加 --changed 说明）
python3 workshop/upload-ledger.py add --path 2026-12-07/report-01 --at '2026-12-08 00:32' \
  --action PATCH --detail '标题统一' --version 3 --snapshot 0d28bf46 --sha <64hex> \
  --verify 'PATCH 200 · 线上文件 SHA-256 与卡片已核验' --changed 'report.html' --note '…'

# 失败事件也要记：--failed --note '原因与回滚'
```

脚本内置校验：路径 / slug 格式、标签存在且 2–6 字、标题计权长度严格 `10 < 权重 < 16`、简介 ≤ 200、关键词 ≤ 50、`snapshot` 6–40 位小写十六进制、`sha` 64 位小写十六进制，`--version`、`--snapshot`、`--sha` 三个参数必须同时提供。

---

## 六、上传命令模板与发布后双验证

```bash
# 从本地部署配置（workshop/<日期>/.local/deploy.env）载入 GLENHE_API 和 GLENHE_TOKEN 后执行。
# 新建项目（POST，返回新 slug）
operation_id=$(uuidgen)
curl --fail-with-body -sS -X POST "$GLENHE_API" -H "Idempotency-Key: $operation_id" -H "Authorization: Bearer $GLENHE_TOKEN" \
  -F "file=@<zip 路径>" -F "title=…" -F "date=YYYY-MM-DD" \
  -F "tag=…" -F "tagColor=#DBEAFE" -F "description=…" -F "keywords=…"

# 更新既有项目（PATCH，先查台账 upload.sqlite 核对归属）
curl --fail-with-body -sS "$GLENHE_API/<slug>" -H "Authorization: Bearer $GLENHE_TOKEN"
# 核对标题与快照。以下假设 GET 返回 writeVersion 为 3。
write_version=3
operation_id=$(uuidgen)
curl --fail-with-body -sS -X PATCH "$GLENHE_API/<slug>" \
  -H "Idempotency-Key: $operation_id" -H "If-Match: \"$write_version\"" -H "Authorization: Bearer $GLENHE_TOKEN" \
  -F "file=@<zip 路径>" -F "title=…" -F "date=…" \
  -F "tag=…" -F "tagColor=…" -F "description=…" -F "keywords=…"
```

- **[MUST] 发布后两步验证（缺一不可）**：
  1. **内容验证**：登录获取会话 → 访问 `/view/<slug>` 提取报告能力 URL → 拉取 `report.html` 确认 `200` 且包含本次特征标题/改动。
  2. **元数据验证**：确认项目卡片渲染的标题、标签、色板与简介无误。失败须立即重传或回滚。
- **[MUST] 登记台账**：无论 POST/PATCH、成功/失败，一律按第五节把本次六字段、`versionNumber` / `snapshotId` / `contentSha256` 与事件写入 `workshop/upload.sqlite`，并同步更新对应日期目录 `.local/deploy.env` 中的 slug。
