import { API_TOKEN_PREFIX } from "@/features/account/api-token-format";
import Link from "next/link";
import { headers } from "next/headers";
import { requireSession } from "@/features/session/session";
import { serverEnv } from "@/infrastructure/environment/server";
import { CodeBlock } from "@/shared/ui/code-block";
import { IconChevronLeft } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/page-header";
import { SectionTitle, StepBadge } from "@/shared/ui/section-title";

const ICON_BACK = <IconChevronLeft className="h-[15px] w-[15px]" />;

export default async function ApiUsagePage() {
  await requireSession();

  // 优先使用服务端配置的可信站点 origin，不信任客户端可伪造的 X-Forwarded-Host。
  let origin = "https://你的域名";
  if (serverEnv.BETTER_AUTH_URL) {
    try {
      origin = new URL(serverEnv.BETTER_AUTH_URL).origin;
    } catch {
      origin = "https://你的域名";
    }
  } else {
    const hs = await headers();
    const host = hs.get("host")?.trim();
    if (host) origin = `http://${host}`;
  }

  const uploadExample = `operation_id=$(uuidgen)
curl -X POST ${origin}/api/v1/reports \\
  -H "Authorization: Bearer ${API_TOKEN_PREFIX}你的令牌" \\
  -H "Idempotency-Key: $operation_id" \\
  -F "title=周报 8 月" \\
  -F "date=2026-08-25" \\
  -F "tag=汇报" \\
  -F "file=@report.zip"`;

  const replaceExample = `curl --fail-with-body ${origin}/api/v1/reports/r_ab12cd34 \\
  -H "Authorization: Bearer ${API_TOKEN_PREFIX}你的令牌"

# 核对标题和快照，假设上一步返回 writeVersion 为 3
operation_id=$(uuidgen)
curl -X PATCH ${origin}/api/v1/reports/r_ab12cd34 \\
  -H "Authorization: Bearer ${API_TOKEN_PREFIX}你的令牌" \\
  -H "Idempotency-Key: $operation_id" \\
  -H 'If-Match: "3"' \\
  -F "title=周报 8 月 v2" \\
  -F "date=2026-08-25" \\
  -F "file=@report-new.zip"`;

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <PageHeader
          title="API 上传使用说明"
          actions={
            <Link href="/account" className="btn-light shrink-0">
              {ICON_BACK}
              返回
            </Link>
          }
        />

        {/* 快速开始 */}
        <section className="doc-section">
          <SectionTitle>快速开始</SectionTitle>
          <ol className="flex list-none flex-col gap-3.5">
            {[
              "在「用户中心 → API 令牌」创建或复制令牌，每个账号一个。",
              "准备单个 report.html，或包含全部资源、可离线打开的 ZIP 文件。",
              "按下方示例上传。成功后保留返回的 slug，后续更新同一份汇报时使用。",
            ].map((t, i) => (
              <li key={i} className="flex items-start gap-3 type-body text-[var(--text-body)]">
                <StepBadge step={i + 1} className="mt-px" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{t}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* 接口详情 */}
        <section className="doc-section">
          <SectionTitle>接口详情</SectionTitle>

          <h3 className="type-subtitle text-[var(--text-primary)]">
            上传新汇报
          </h3>
          <div className="mt-3">
            <CodeBlock label="POST /api/v1/reports" code={uploadExample} />
            <p className="mt-3 type-caption text-[var(--text-secondary)]">
              返回示例
            </p>
            <pre className="mt-1 whitespace-pre-wrap font-mono type-code text-[var(--text-body)]">
              {JSON.stringify({ ok: true, slug: "r_xxxxxxxx", writeVersion: 1, versionNumber: 1, snapshotId: "a3f9c21d", contentSha256: "..." }, null, 2)}
            </pre>
          </div>

          <h3 className="mt-8 type-subtitle text-[var(--text-primary)]">
            替换已有汇报的文件
          </h3>
          <p className="mt-1.5 type-caption text-[var(--text-secondary)]">
            先用 GET 获取当前 writeVersion，核对目标后将该值带双引号传给 If-Match。每次保存都会改变编辑版本。仅传元信息时文件版本保持不变，上传文件会更新 versionNumber 和 snapshotId。
          </p>
          <div className="mt-3">
            <CodeBlock label="PATCH /api/v1/reports/<slug>" code={replaceExample} />
          </div>

          <h3 className="mt-8 type-subtitle text-[var(--text-primary)]">
            请求字段
          </h3>
          <div className="mt-3 flex flex-col gap-2">
            {[
              { f: "title", req: true, d: "汇报名称，最长 20 字（汉字计 1，半角字母、数字及英文标点计 0.5）" },
              { f: "date", req: true, d: "汇报日期，格式 YYYY-MM-DD" },
              { f: "file", req: true, d: "report.html 或 ZIP 压缩包，最大 50 MB；ZIP 解压后 ≤ 100 MB、≤ 50 个文件、≤ 5 层目录" },
              { f: "displayMode", req: false, d: "展示模式：frame（默认，带平台汇报外壳）或 bare（网页发布，无外壳、新标签页打开）；省略时，新建默认使用 frame，更新则保留原模式" },
              { f: "tag", req: false, d: "标签，最长 6 字" },
              { f: "tagColor", req: false, d: "标签颜色（色板值，可选）" },
              { f: "description", req: false, d: "简介，最长 200 字" },
              { f: "keywords", req: false, d: "关键词，最长 50 字" },
            ].map((r) => (
              <div key={r.f} className="flex flex-col gap-1 sm:flex-row sm:gap-5">
                <code className="w-[110px] shrink-0 font-mono type-code text-[var(--text-primary)]">
                  {r.f}
                  {r.req && <span className="ml-0.5 text-[var(--danger-text)]">*</span>}
                </code>
                <span className="type-caption text-[var(--text-secondary)]">
                  {r.d}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 注意事项 */}
        <section className="doc-section mb-0">
          <SectionTitle>注意事项</SectionTitle>
          <div className="flex flex-col gap-3 type-body text-[var(--text-secondary)]">
            <p>每次新操作生成一个 UUID。若响应丢失，在 7 天内用相同编号、内容和编辑版本重试，只重发写入命令。收到 409 时检查编号是否重复使用，收到 412 时重新核对并合并修改，收到 428 时补齐编辑版本。</p>
            <p>API 令牌默认掩码显示，点击眼睛图标可查看明文或一键复制；若疑似泄露，点击「更换令牌」即可使旧令牌立即失效。</p>
            <p>配额与网页上传共享：个人总存储 2 GB，全站 20 GB。</p>
            <p>请求频率限制：每分钟最多 30 次；10 分钟内认证失败达 20 次将暂时锁定。</p>
          </div>
        </section>
      </div>
    </main>
  );
}
