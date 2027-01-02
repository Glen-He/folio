# 云服务器部署

Folio 使用 Node.js 24+、pnpm 12.26.0 和 PostgreSQL 18。生产运行在云服务器，应用进程由服务管理器维护；数据库和报告目录使用持久化存储。基础安装步骤见 [README](../README.md)，完整变量见 [`.env.example`](../.env.example)。

## 项目代码分发

- **[MUST] Mac 与 zjpt**。Mac 的代码提交成功推送到 GitHub 后，由 Mac 通过 SSH 发起 zjpt 更新。zjpt 从 GitHub 拉取对应分支，核对当前提交 SHA 与本次已推送的目标 SHA 一致。zjpt 代码检出目录下的 `workshop/` 即汇报工作区。
- **[MUST] Orion**。生产部署时在 Orion 直接从 GitHub 拉取目标提交，核对 SHA 后再构建和部署。GitHub 推送后的 zjpt 更新与 Orion 部署是独立操作。

汇报工作区同步和线上 API 发布按[汇报发布规范](./standards/report-publishing.md)执行。

## 网络入口和域名

配置两个 HTTPS origin，例如主站 `https://folio.example.com` 和内容域 `https://reports.example.net`，分别填写 `BETTER_AUTH_URL` 与 `REPORTS_ORIGIN`。内容域不得设置主站会话 Cookie；不要给认证 Cookie 设置覆盖两者的父域。两域均代理到同一应用，应用自身负责内容域隔离与 capability 校验。不要通过静态文件服务直接公开 `REPORTS_DATA_DIR`。

应用端口只监听 loopback（例如 `pnpm start --hostname 127.0.0.1 --port 3000`），或在容器私有网络中仅向反向代理开放。数据库端口同样不向公网开放。`TRUSTED_PROXIES` 只控制转发地址链的解析，不能替代防火墙或连接来源限制。报告内容域隔离使用请求的 `Host` 判定，必须保证应用端口只能经反向代理访问；若端口可被公网直连，攻击者可伪造 `Host` 削弱这层边界。

单层 Nginx / OpenResty 部署，在两个域名各自的 HTTPS `server` 中使用以下代理配置，并为其他 Host 配置拒绝请求的默认站点：

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Real-IP $remote_addr;
    client_max_body_size 51m;
}
```

这里覆盖客户端传入的转发头，不能直接透传伪造值。应用和 Better Auth 共用 XFF 解析规则：从右向左跳过 `TRUSTED_PROXIES` 中的可信代理，使用第一个非代理地址；无有效地址时进入共享限流桶。IPv4 映射地址统一为 IPv4，IPv6 按 /64 子网归一化。

如果前面还有 CDN / 负载均衡，必须限制源站只接受这些可信入口，并按照该服务的真实来源机制配置代理：最外层清除伪造地址，后续可信节点追加其连接来源。`TRUSTED_PROXIES` 只填写实际代理 IP / CIDR，不得填写整个互联网地址范围。配置后通过实际请求确认限流识别的是客户端，不要照搬单层示例，否则会把客户端地址覆写为 CDN 地址。

## 日志和维护

分享 token、报告 capability、提取码以及密码重置参数均可能出现在 URL 中。应用的日志脱敏不覆盖代理服务器；Nginx/CDN/APM 不应记录原始 URL、查询参数、Cookie、Authorization、请求体或内部认证 proof。可在 Nginx `http` 块定义仅记录方法、状态和耗时的日志格式：

```nginx
log_format folio_safe '$request_method $status $body_bytes_sent $request_time';
access_log /var/log/nginx/folio-access.log folio_safe;
```

同时检查错误日志和上游观测平台的采集配置，避免原始请求被另一路日志收集。数据库中的安全审计记录按 `SECURITY_LOG_RETENTION_DAYS` 清理，需限制访问并保护备份。

应用启动后会自动运行维护调度器。需要从服务器定时任务主动触发时，可向 `POST /api/internal/maintenance` 发送请求，在 `Authorization: Bearer` 中提供 `MAINTENANCE_SECRET`。凭证由受限配置文件或服务管理器注入，不能写进 URL 或公开日志。该任务清理过期安全数据、过期账号和残留存储文件；游客沙箱由进程内每 60 秒的独立调度器清理，不由外部维护接口触发。多实例共用数据库锁协调执行；本轮租约已被其他实例持有时接口返回 `{ok:true,skipped:true}`，不视为失败。不使用 GitHub Actions。

`GET /api/health` 分别检查常规维护和游客清理，周期为 15 分钟和 1 分钟。任务失败立即降级，首次启动或上次成功后超过各自三个周期仍未成功也返回 503。报告目录不可读写或可用空间不足时同样降级。排查请求时用 `X-Request-Id` 对应服务端 `requestId`，用 `runId` 关联同轮维护。

文件读取租约由单个应用进程共享。共用同一报告目录时保持单应用进程，停旧进程前排空在途下载。任务层的数据库互斥不覆盖跨进程文件回收。

## 升级与验证

凭据存储使用版本化密文。更改密钥派生上下文、认证头或密文格式时，先停止写入，在隔离库完成转换和恢复演练。启用新实例前逐条核对分享令牌与原查找摘要、面板条目标识及汇报文件摘要。旧格式不能直接交给新实例，回滚时应同时恢复匹配的代码、密钥和数据。

升级前备份 PostgreSQL、报告数据和加密密钥。分享与邀请码密文依赖对应密钥，不能只恢复数据库而丢弃密钥。迁移由应用的数据库初始化流程执行，部署新版本时检查迁移和健康日志。当前版本要求迁移记录已有校验和。遇到校验和缺失或不一致时停止部署，核对历史版本与备份，不自动补写。

本地验证使用独立临时数据库、临时报告目录和测试密钥，不连接生产数据，也不把 `workshop/` 当作运行目录。按改动运行 lint、`pnpm typecheck`、单元测试；结构变化还需运行 `pnpm check:imports` 与 `pnpm check:architecture`。数据库变更通过 `TEST_DATABASE_URL` 指定隔离库运行集成测试，最终验证生产构建；浏览器测试需要显式提供 `E2E_DATABASE_URL` 和 `E2E_REPORTS_DATA_DIR` 指向隔离库和临时目录（命令会先执行构建），结束后关闭临时服务并清理数据。

`pnpm verify:full` 使用回环地址的 PostgreSQL 18、当前系统用户和三个随机临时库，要求本地具备建库权限、已缓存的锁定依赖、Chromium 和 WebKit。脚本在临时副本执行 `pnpm verify` 和浏览器回归，退出时删除本次创建的库与目录。工作区的环境契约和汇报设计检查另行运行。
