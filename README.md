# Folio

**自托管的工作汇报与网页发布平台。** 把 HTML 汇报集中管理，按项目整理，并通过分享链接或分享面板安全地发布给他人。

Folio 适合需要展示工作进展、分析结果或交互式网页内容的团队。报告文件保存在你自己的服务器上；你可以选择带平台导航的汇报展示，也可以直接发布不带平台外壳的网页。

## 功能

- **集中管理报告**：按日期、项目标签和关键词整理内容，支持更新、搜索和排序。
- **两种展示模式**：汇报展示保留平台界面；网页发布以全屏方式展示网页本身。
- **灵活分享**：为报告创建多个分享链接，设置访问密码和有效期，查看访问次数，并随时停用、撤销或更换链接。
- **分享面板**：把多份报告组合到同一个面板链接中，集中管理访问设置和面板内容。
- **API 上传**：使用个人 API 令牌，通过 HTTP API 上传报告或更新现有内容。
- **账号与访问管理**：支持邮箱验证、邀请注册、管理员注册策略，以及限时游客体验。

## 阅读与分享

- 打开汇报默认从头阅读。同一版本有本机阅读进度时，可在目录中选择「继续上次阅读」。分享位置可以直达指定内容。
- 分享管理默认显示面板，用于集中管理多份汇报。切换到「分享链接」可按汇报查找单条链接、修改备注或撤销访问。
- 上传前的静态预览只显示本地内容。脚本、交互图表和三维视图请在阅读页验证。

## 报告格式

上传单个 HTML 文件，或上传包含根目录入口文件 `report.html` 的 ZIP。需要的图片、样式表、脚本和其他资源应一并放入 ZIP，并使用报告能够访问的相对路径。

```text
report.html
assets/
├── style.css
└── chart.js
```

当前限制：单次上传不超过 50 MiB；ZIP 解压后单份报告不超过 100 MiB、50 个文件和 5 层目录；单个账号的报告存储上限为 2 GiB，所有游客沙箱合计上限为 1 GiB。全站报告存储达到 16 GiB 时记录预警、达到 20 GiB 时暂停上传，需要管理员清理空间。

## 自托管部署

项目当前使用 Node.js 24+、pnpm 12.26 和 PostgreSQL 18。生产环境还需要可发送邮件的 SMTP 服务、HTTPS 反向代理，以及应用目录之外的持久化报告存储卷。

```bash
git clone https://github.com/Glen-He/folio.git
cd folio
corepack enable
pnpm install --frozen-lockfile
```

根据 [`.env.example`](./.env.example) 配置应用环境变量。生产环境建议由进程管理器或容器平台注入配置；本地开发可复制为 `.env.local`。首次启动会初始化并迁移数据库。

```bash
pnpm build
pnpm start
```

部署时请注意：

- `DATABASE_URL` 指向 PostgreSQL 数据库；发布升级前应备份数据库和报告存储卷。
- `REPORTS_DATA_DIR` 必须指向应用代码目录之外的可写持久化目录。容器部署时，将其挂载到持久卷。
- `BETTER_AUTH_URL` 设置为用户访问的 HTTPS 主站地址。生产环境还应将 `REPORTS_ORIGIN` 配置为独立的 HTTPS 报告内容域，并通过反向代理转发到应用。
- 生产环境需要配置 `SMTP_HOST`、`SMTP_USER` 和 `SMTP_PASS`，用于发送邮箱验证码等邮件。
- `BETTER_AUTH_SECRET`、`INVITE_CODE_SECRET`、`SHARE_SECRET`、`SHARE_TOKEN_ENCRYPTION_KEY` 和 `API_TOKEN_ENCRYPTION_KEY` 都是至少 32 字符的密钥。可用 `openssl rand -hex 32` 生成；请分别生成并安全保存。更换或丢失这些密钥可能使现有会话、邀请码、API 令牌或分享凭证失效。
- 生产环境配置 `MAINTENANCE_SECRET`，并建议每 15 分钟调用一次 `POST /api/internal/maintenance`，请求头使用 `Authorization: Bearer <MAINTENANCE_SECRET>`。

所有环境变量的说明和示例值见 [`.env.example`](./.env.example)。不要将密钥、数据库备份或报告数据目录提交到版本库。

生产反向代理、独立内容域和维护任务配置见 [部署指南](./docs/deployment.md)。

## 上传 API

在账号设置中创建 API 令牌，并通过 `Authorization: Bearer` 请求头认证。`POST /api/v1/reports` 接受 `multipart/form-data`；必填字段为 `title`、`date` 和 `file`，其中 `file` 可以是 HTML 或 ZIP。可选的 `displayMode` 接受 `frame`（汇报展示）或 `bare`（网页发布）。

```bash
operation_id=$(uuidgen)
curl -X POST "https://your-folio.example/api/v1/reports" \
  -H "Idempotency-Key: $operation_id" \
  -H "Authorization: Bearer pat_v1_your_api_token" \
  -F "title=项目周报" \
  -F "date=2026-09-27" \
  -F "displayMode=frame" \
  -F "file=@./report.html;type=text/html"
```

每次新发布生成一个 UUID，用 `Idempotency-Key` 发送。结果不明时，7 天内仅重发相同请求，保留原编号。成功响应包含 `slug` 和 `writeVersion`。

更新前用同一令牌调用 `GET /api/v1/reports/{slug}`，核对标题和快照并保存编辑版本。若 `writeVersion` 为 3，请携带 `If-Match: "3"`。收到 412 时核对差异后重新编辑。使用 `PATCH /api/v1/reports/{slug}` 更新报告文件或元信息；请求仍必须是 `multipart/form-data`，且 `title`、`date` 必填，省略 `file` 时只更新元信息。API 上传与网页上传遵循相同的权限、配额和文件校验规则。

## 本地开发

本地开发需要 PostgreSQL 和配置好的环境变量；`REPORTS_DATA_DIR` 应使用仓库目录之外的临时或专用目录。

```bash
pnpm dev
```

常用检查命令：

```bash
pnpm lint
pnpm typecheck
pnpm test:unit
```

运行 `pnpm test:integration` 时，将 `TEST_DATABASE_URL` 指向隔离测试库，Vitest 为各测试文件创建并清理临时汇报目录。浏览器测试先执行生产构建，请先按 [`.env.example`](./.env.example) 配置测试密钥、`REPORTS_DATA_DIR` 和其他构建所需变量，再运行 `E2E_DATABASE_URL=postgresql://... E2E_REPORTS_DATA_DIR=/path/to/isolated-reports pnpm test:e2e`。浏览器测试会在 `E2E_DATABASE_URL` 指定的隔离库中创建和删除账号。更多开发约定见 [`AGENTS.md`](./AGENTS.md)。

## 许可

Folio 自有代码和文档采用 MIT License，详见 [`LICENSE`](./LICENSE)。汇报随包分发的 ECharts 6.1.0 采用 [Apache License 2.0](./reports/demo-templates/tpl-01/assets/echarts.min.js.LICENSE.txt)，随附声明见 [NOTICE](./reports/demo-templates/tpl-01/assets/echarts.min.js.NOTICE.txt)。
