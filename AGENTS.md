# Folio 项目工程与设计总纲

本文件只保留**跨任务全局必守红线**与**按需规范路由表**；具体领域细则全部沉淀在 `docs/standards/` 中。**动手改动前，必须先按下方路由表完整阅读本次任务对应的规范文件。**

---

## 一、规范分级（全仓统一）

所有规范条目均显式标注刚性等级：

- **`[MUST]`（强制红线）**：无条件遵守，违反即打回，不得自行变通或绕过。
- **`[SHOULD]`（默认标准）**：默认遵循。仅在有明确业务、科学或阅读体验依据时调整，并在交付时说明原因。
- **`[MAY]`（灵活建议）**：推荐实践，按具体页面或科学内容场景灵活裁量。

**[MUST] 规范编写风格一致**：新增或修订规范时，优先对齐目标文件既有表述风格与抽象粒度。正文讲清原则、行为和边界，避免把具体 HTML 标签、类名或 CSS 声明写进规则正文（结构映射统一收入对照表）；沿用短句、扁平条目和克制语气，不额外叠套加粗小标题、多层子列表或大段反例，跨文件只引用不重复。

---

## 二、任务 → 必读规范路由表（按需阅读）

**[MUST]** 改动对应区域前，先读取右侧标注的规范文件。设计任务先读共享规范，再读对应领域；来源、3D 与发布仅在涉及时加读：

| 任务 / 改动范围 | 必读规范文件 |
|---|---|
| **A 带 · 全站设计系统（平台与汇报通用）** | |
| 平台与汇报的视觉、组件、交互、无障碍及界面文案 | [共享设计规范](./docs/standards/ui-foundations.md) |
| **B 带 · 领域专有模式** | |
| 修改 `src/**` 平台页面原型、认证注册、拖拽排序或分享管理流程 | [docs/standards/platform-patterns.md](./docs/standards/platform-patterns.md) |
| 制作 HTML 汇报或修改 `workshop/design-system/`、科学写作与离线脚本 | [docs/standards/report-core.md](./docs/standards/report-core.md) |
| 修改汇报中的文献、PDB 结构、数据库、文档、说明书等来源引用与弹窗 | [docs/standards/report-sources.md](./docs/standards/report-sources.md) |
| 修改汇报中的 3Dmol 结构视图、相机视角或 3D 交互 | [docs/standards/report-3d-viewer.md](./docs/standards/report-3d-viewer.md) |
| 同步汇报或打包 `report.zip` | [docs/standards/report-publishing.md](./docs/standards/report-publishing.md) |
| 通过 POST/PATCH 发布线上汇报 | [docs/standards/report-publishing.md](./docs/standards/report-publishing.md) · Mac 本地上传台账 `workshop/upload.sqlite` |
| **C 带 · 工程与代码规范** | |
| 修改 `src/**` 后端、路由、重构目录、依赖边界或注释/日志/异常/文案 | [docs/standards/architecture.md](./docs/standards/architecture.md) · [docs/standards/code-and-i18n.md](./docs/standards/code-and-i18n.md) |
| 推送 GitHub、更新 zjpt 代码或部署 Orion | [docs/deployment.md](./docs/deployment.md) |

---

## 三、全局必守红线（跨所有任务生效）

### 1. 运行与部署边界
- **[MUST]** 云服务器是唯一长期运行环境，不把本地服务当作生产部署。本地验证迁移、构建或浏览器流程时使用隔离临时库与临时报告目录，验证结束立即清理；不得把 `workshop/` 当作运行时数据目录或随本地部署删除。
- **[MUST]** 默认不得启动或常驻 `next dev` / `next-server`；能通过静态检查、单测或短时自动化验证完成的任务不得开服。仅确需浏览器交互验收时临时启动，自动验证完立即关闭；若需用户亲自查看，必须明确提示服务器运行中及 CPU 占用，用户确认完成后立即停止并清理临时数据。
- **[MUST] 代码分发**。Mac 成功推送到 GitHub 后，才从 GitHub 更新 zjpt 到对应提交。Orion 生产代码只从 GitHub 拉取。

### 2. 自动化、提交与代码洁净
- **[MUST] 最佳实践优先**：优先采用官方标准或业内成熟方案，直接解决根因。允许按需重构，不用临时补丁掩盖问题。
- **[MUST]** 能通过事件、明确状态或标准接口确认完成的操作，禁止用固定延时猜测就绪。实现选型、冗余清理与验证遵循[架构规范](./docs/standards/architecture.md#三实现选型与代码审查)。
- **[MUST] 禁用 GitHub 自动化**：禁止新增 `.github/workflows/*.yml`（含 CI 流水线）与 `.github/dependabot.yml`；所有 lint / typecheck / test / build 均在本地手动运行。
- **[MUST] 提交信息格式**：commit message 只写单行英文 conventional commits（`feat` / `fix` / `refactor` / `docs` / `chore` / `test` / `perf` + 一句话说明），不加 body、不写中文、不写多行。
- **[MUST] 零过时兼容代码**：无真实调用方、无受支持环境需求或已被新能力替代的旧 props、兼容分支、废弃样式、无用导出与测试一律直接删除，不保留历史包袱。

### 3. 架构与语言分层底线
- **[MUST] 平台依赖方向**：`app → features → infrastructure`，`app / features → shared`；禁止反向依赖、禁止 Feature 循环依赖、禁止新建 `lib/` / `utils.ts` / `helpers.ts` / `common.ts` 垃圾桶；结构变更后运行 `pnpm check:imports` 与 `pnpm check:architecture`。
- **[MUST] 信息四层语言边界**：源码注释写中文（技术标识留英文，中英数字间加空格）；`logger` 与 `throw` 内部异常 `message` 写英文（参数入 `ctx` / 强类型字段）；用户可见中文集中放在领域文案模块或 API 边界，禁止混写。文件统一 UTF-8 无 BOM。

### 4. 平台与汇报边界
- **[MUST] 设计系统统一**：按 `ui-foundations.md` 统一色板、排版、圆角、组件与交互。页面使用样式角色，尺寸和色值在设计系统内定义；页面与业务模式各守边界（`platform-patterns.md` 管平台，`report-*.md` 管汇报），不把单份汇报的定制选择写回平台规则。
- **[MUST] 汇报同步与发布底线**。Mac 修改完汇报后由 Mac 发起同步到 zjpt。zjpt 修改完留在 zjpt，用户明确要求时再由 Mac 拉取。两端只同步汇报文件，各自重建并校验 `report.zip`。Orion 的线上汇报只通过平台 API 发布，上传前核对 Mac 本地台账 `workshop/upload.sqlite` 的 slug 归属（新建 POST、更新 PATCH），六字段一次填全且 `title` 与 HTML `<title>` 字面完全一致。
