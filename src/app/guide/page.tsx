"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CodeBlock } from "@/shared/ui/code-block";
import {
  IconChevronLeft,
  IconChevronRight,
  IconDisclosurePlus,
  IconInfo,
  IconLock,
  IconUpload,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/page-header";
import { SectionTitle, StepBadge } from "@/shared/ui/section-title";

// 汇报页制作指南：从 Home 页头 / 新建汇报页进入
// 视觉与 account-shell 体系一致（1080px 轨道、白卡 22px 圆角）；
// 操作和选中态统一引用平台的语义颜色变量。

const PROMPT = `请根据我提供的工作材料，制作一份可上传到汇报平台的 HTML 数据汇报。先理解材料、汇报目的和读者，再设计合适的信息结构与视觉表达；材料不足时先向我确认，不得编造材料之外的数据。

一、设计自由度与视觉协调
除下方明确写明的页面外壳、视觉协调建议、运行环境和交付要求外，卡片内部的版式、列数、层级、图表类型与交互方式可根据材料自由设计，勿套用固定模板。

二、页面外壳与视觉协调（与平台风格保持和谐）
1. 页面背景使用 #f5f5f7，主内容区宽度 1280px 并水平居中。最外层容器左右留白设为 0，使卡片外沿与汇报顶部栏对齐。
2. 内容由白色圆角大卡片承载（圆角 22–24px、无重阴影），首张卡片距顶 26px、卡片间距 26px、末张卡片距底 72px，卡片四边内边距为 50px。
3. 不要重复制作页面级大标题、页头、返回按钮、分享按钮或 Logo，平台会在上方统一提供。
4. 每张卡片围绕一个主题，正文和图表随整页自然滚动。卡片内部的字体、控件和排版根据材料自行设计。

三、产物与打包
1. 输出在同一个文件夹中，主文件必须命名为 report.html，使用 UTF-8 编码、中文呈现。
2. 若仅含 report.html，可直接上传；若包含数据、样式、脚本、图片、视频或 PDF 等辅助文件，放入同一文件夹或子目录并以相对路径引用（如 ./images/a.png，勿使用以 / 开头的路径）。
3. 多文件上传时需打包为 ZIP，report.html 必须位于 ZIP 根目录，勿将外层文件夹整体压入包内。

四、运行环境与资源边界
1. 支持 HTML、CSS、JavaScript、Canvas、SVG、WebGL、包内音视频与 PDF、下载、用户点击打开的 HTTPS 外链（target="_blank" rel="noopener noreferrer"），以及 Blob Worker。
2. 页面需同时兼容在线隔离沙箱与本地离线打开（file://）：勿依赖 Cookie、localStorage、IndexedDB、Service Worker、主站 API、顶层跳转或设备权限；交互状态须保存在内存或 DOM 中。大数据集请以相对路径 <script> 引入数据文件，勿使用 fetch() 读取本地 JSON（file:// 协议下会被浏览器拦截）。
3. 只能加载汇报包内资源，禁止调用外部 API、CDN，禁止加载外链图片、字体、音视频或 iframe；所需图表库、样式与媒体文件须随汇报一并打包并使用相对路径引用。
4. 表单仅用于页内交互时须用 JavaScript 阻止默认提交。

五、图表与媒体建议
1. 图表可选用 HTML/CSS、SVG、Canvas、WebGL，或随包引入轻量前端图表库并以相对路径引用；数据与脚本建议使用 defer，在 DOMContentLoaded 后初始化并提供加载失败提示。
2. 照片和截图建议转为 WebP 并按实际显示尺寸缩放，保持独立文件相对路径引用、首屏外懒加载，勿将大图转为 base64（Data URI）内联至 HTML。
3. 视频优先使用 MP4（H.264 + AAC），建议设置 poster 与 preload="metadata"。

六、交付检查与上传限额
1. 确认 report.html 直接双击本地打开（file://）即可完整呈现，包内相对路径全部有效，图表与交互可用，核心数据与原始材料一致。
2. 限额：单次上传 HTML 或 ZIP 不超过 50 MB、解压总大小不超过 100 MB、文件总数不超过 50 个、目录深度不超过 5 层；单账号总存储上限 2 GB（游客体验合计上限 1 GB）。`;

const ICON_BACK = <IconChevronLeft className="h-[15px] w-[15px]" />;

/**
 * 提示行：统一灰色小图标 + 统一灰色文字，无底色无边框。
 * 注意：图标、正文使用辅助文字色，重点词用深色加粗——
 * 不再出现彩色图标与黑色正文混排。
 */
function NoteRow({
  icon,
  className = "mt-3",
  children,
}: {
  icon: "info" | "upload" | "lock";
  className?: string;
  children: React.ReactNode;
}) {
  const icons = {
    info: <IconInfo strokeWidth={2} className="h-[13px] w-[13px] shrink-0 translate-y-[3px]" />,
    upload: <IconUpload strokeWidth={2} className="h-[13px] w-[13px] shrink-0 translate-y-[3px]" />,
    lock: <IconLock strokeWidth={2} className="h-[13px] w-[13px] shrink-0 translate-y-[3px]" />,
  } as const;
  return (
    <div className={`${className} flex items-start gap-2 type-caption text-[var(--text-secondary)]`}>
      {icons[icon]}
      <span>{children}</span>
    </div>
  );
}

/** 流程节点 */
function FlowNode({ step, t, d }: { step: number; t: string; d: string }) {
  return (
    <div className="flex flex-col rounded-[var(--radius-control)] bg-[var(--surface-sunken)] px-5 py-[18px]">
      <div className="flex items-center gap-2 type-subtitle text-[var(--text-primary)]">
        <StepBadge step={step} />
        <span>{t}</span>
      </div>
      <div className="mt-[5px] type-caption text-[var(--text-secondary)]">{d}</div>
    </div>
  );
}

/** 使用节点：上传之后的 2x2 子卡 */
function UsageNode({ t, d }: { t: string; d: string }) {
  return (
    <div className="rounded-[var(--radius-control)] bg-[var(--surface-sunken)] px-5 py-4">
      <div className="type-subtitle text-[var(--text-primary)]">{t}</div>
      <div className="mt-[5px] type-caption text-[var(--text-secondary)]">{d}</div>
    </div>
  );
}

/** FAQ 折叠行：复用全站统一 .disclosure-item（顶边细线 + 展开/收起 + 24px 圆形＋/－） */
function FaqTile({ no, q, a }: { no: number; q: string; a: React.ReactNode }) {
  return (
    <details className="disclosure-item">
      <summary
        className="disclosure-summary type-control"
        onMouseDown={(e) => {
          if (e.detail > 1) e.preventDefault();
        }}
      >
        <span className="disclosure-title flex items-baseline gap-2">
          <span className="w-[18px] shrink-0 text-right tabular-nums text-[var(--text-secondary)]">
            {no}.
          </span>
          <span>{q}</span>
        </span>
        <span className="disclosure-status" aria-hidden="true">
          <span className="disclosure-status-closed">展开</span>
          <span className="disclosure-status-open">收起</span>
        </span>
        <span className="disclosure-plus" aria-hidden="true">
          <IconDisclosurePlus />
        </span>
      </summary>
      {/* 答案缩进 = 序号槽 18px + 间距 8px（gap-2），与问题文字对齐 */}
      <div className="pb-5 pl-[26px] type-caption text-[var(--text-secondary)]">
        {a}
      </div>
    </details>
  );
}

export default function GuidePage() {
  return (
    <Suspense fallback={null}>
      <GuideContent />
    </Suspense>
  );
}

function GuideContent() {
  // 返回目标：优先用来源路径（?from=），仅接受站内单斜杠路径防开放重定向；默认回首页
  const from = useSearchParams().get("from");
  const backHref =
    from && from.startsWith("/") && !from.startsWith("//") ? from : "/home";

  return (
    <main className="min-h-svh bg-[var(--page-bg)] text-[var(--text-primary)] antialiased">
      <div className="account-shell">
        <PageHeader
          title="汇报页制作指南"
          actions={
            <Link href={backHref} className="btn-light shrink-0">
              {ICON_BACK}
              返回
            </Link>
          }
        />

        {/* 制作流程 */}
        <section className="doc-section">
          <SectionTitle>制作流程</SectionTitle>
          <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[1fr_28px_1fr_28px_1fr] md:gap-0">
            <FlowNode step={1} t="发模板给 AI" d="复制下方模板发送给 AI：对话式 AI 须在文末附上材料；办公 AI 可直接发送。" />
            <div className="hidden items-center justify-center text-[var(--icon-muted)] select-none md:flex" aria-hidden="true">
              <IconChevronRight className="h-4 w-4" />
            </div>
            <FlowNode step={2} t="AI 生成汇报页" d="AI 生成包含主文件 report.html 及可选辅助文件（如 data.js、图片等）的文件夹；简单汇报可仅为单个 HTML 文件。" />
            <div className="hidden items-center justify-center text-[var(--icon-muted)] select-none md:flex" aria-hidden="true">
              <IconChevronRight className="h-4 w-4" />
            </div>
            <FlowNode step={3} t="上传" d="单文件 HTML 可直接上传；含辅助文件时须打包为 ZIP。在首页点击「＋」新建汇报，上传文件并填写信息。" />
          </div>
        </section>

        {/* Prompt */}
        <section className="doc-section">
          <SectionTitle>Prompt</SectionTitle>
          <div className="mb-6 grid grid-cols-1 gap-6 md:grid-cols-2">
            <UsageNode t="用于对话式 AI" d="复制模板，并在文末附上工作材料一并发送" />
            <UsageNode t="用于办公 AI" d="直接发送模板即可；办公 AI 已读取工作文档，无需另附材料" />
          </div>
          <CodeBlock label="汇报页生成模板" code={PROMPT} />
          <NoteRow icon="info" className="mt-6">
            请核对关键数据。超出所给材料的部分，AI 可能会自行补全或编造。
          </NoteRow>
        </section>

        {/* 文件结构与上传 */}
        <section className="doc-section">
          <SectionTitle>文件结构与上传</SectionTitle>
          <p className="-mt-3 mb-6 type-caption text-[var(--text-secondary)]">
            仅含 report.html 时可直接上传；若包含图片、脚本等资源，须选中文件夹内的全部文件与子目录压缩为 ZIP，并确保 report.html 位于压缩包根目录。
          </p>
          <div className="rounded-[var(--radius-control)] bg-[var(--surface-sunken)] px-5 py-4">
            <div className="font-mono type-code [overflow-wrap:anywhere] text-[var(--text-primary)]">
              <div>汇报文件夹</div>
              {[
                ["├──", "report.html", "必选，文件名不可更改；打包为 ZIP 时须置于根目录，为汇报页入口"],
                ["├──", "data.js", "可选：数据文件，HTML 内以相对路径引用"],
                ["├──", "style.css", "可选：独立样式表，包内图片与字体同样可用"],
                ["├──", "chart.js", "可选：其他脚本 / 图片 / 字体等辅助文件"],
                ["└──", "…", "其他资源请用相对路径引用"],
              ].map(([branch, name, description]) => (
                <div
                  key={name}
                  className="grid grid-cols-[32px_minmax(0,1fr)] items-baseline max-sm:mt-2 sm:grid-cols-[44px_130px_28px_minmax(0,1fr)]"
                >
                  <span>{branch}</span>
                  <span className={name === "report.html" ? "font-semibold text-[var(--accent-text)]" : undefined}>
                    {name}
                  </span>
                  <span className="max-sm:hidden">←</span>
                  <span className="max-sm:col-start-2 max-sm:text-[var(--text-secondary)]">{description}</span>
                </div>
              ))}
            </div>
          </div>
          <NoteRow icon="info" className="mt-6">
            上限：上传文件 50 MB（HTML 或 ZIP）、解压后总大小 100 MB、最多 50 个文件、目录深度不超过 5 层。
          </NoteRow>
          <NoteRow icon="lock">
            汇报只允许加载包内资源。脚本、图片、字体、媒体及其他依赖均须放入汇报文件夹，并以相对路径引用。
          </NoteRow>
        </section>

        {/* 上传之后 */}
        <section className="doc-section">
          <SectionTitle>上传之后</SectionTitle>
          {/* grid-auto-rows:1fr 四卡等高，自动适配内容最多的那张 */}
          <div className="grid auto-rows-fr grid-cols-1 gap-4 md:grid-cols-2">
            <UsageNode
              t="查看"
              d="点击首页汇报卡片即可进入汇报页。顶部栏提供标题、分享及返回入口，向下滚动时自动收起。"
            />
            <UsageNode
              t="分享"
              d="点击右上角「分享」，可将汇报加入多个分享面板，或生成带 4 位提取码与有效期的分享链接。访客无需登录即可浏览，并可下载当前版本的离线 ZIP 包；全部授权可在「分享管理」中统一管理。"
            />
            <UsageNode
              t="编辑"
              d="通过卡片编辑入口可随时修改标题、日期、标签、关键词及简介，也可更换汇报文件（不更换则保留原文件）。"
            />
            <UsageNode
              t="删除"
              d="删除操作需输入确认码以防误删。删除后，汇报文件、面板入口及分享链接将一并失效且不可恢复。"
            />
          </div>
        </section>

        {/* 常见问题 */}
        <section className="doc-section mb-0">
          <SectionTitle>常见问题</SectionTitle>
          {/* overflow-anchor:none：把 FAQ 列表排除出浏览器滚动锚定候选。
              否则展开某条时，下方条目被选作锚点又被推下，浏览器为保持
              锚点不动会自动下滚，导致被点击的条目向上跳动 */}
          <div className="flex flex-col [overflow-anchor:none]">
            <FaqTile
              no={1}
              q="图表怎么画？"
              a="可以使用 HTML/CSS、SVG、Canvas、WebGL 或合适的第三方图表库；使用第三方图表库时，将对应脚本文件放入汇报文件夹并以相对路径引用即可，勿依赖外部 CDN。"
            />
            <FaqTile
              no={2}
              q="图片能放吗？"
              a="可以。将图片放入汇报文件夹并以相对路径引用；平台不加载外链图片。照片和截图建议转为 WebP 并缩放到接近实际展示尺寸，勿将大图转为 Data URI；首屏外图片启用懒加载，图集切换仅预取相邻图片。"
            />
            <FaqTile
              no={3}
              q="生成效果不满意？"
              a="可在对话中继续提出修改意见（如「拆分为两张卡片」「更换图表类型」），定稿后再上传；已上传的汇报亦可在编辑页随时更换文件。"
            />
            <FaqTile
              no={4}
              q="上传后页面空白？"
              a="上传 ZIP 包时，请先确认 report.html 位于压缩包根目录且文件名无误，再检查辅助文件的相对路径。若压缩时多套了一层外层文件夹（路径变为「文件夹名/report.html」），页面将显示空白。"
            />
            <FaqTile
              no={5}
              q="单独上传 HTML 后，图片或数据文件无法加载？"
              a="单文件 HTML 上传仅适用于脚本、样式与图片全部内联的独立页面。若页面还引用了 data.js、images/ 等辅助文件，须选中全部文件与子目录一并打包为 ZIP 上传。"
            />
            <FaqTile
              no={6}
              q="新建汇报时，若名称、关键词或简介提示「xx 字内」，计数规则是什么？"
              a="规则为：汉字计 1，半角字母、数字及英文标点计 0.5（即 20 字上限可容纳 20 个汉字或 40 个半角字符）。标签按字符数计算（汉字与字母均计 1）。输入超限时系统不作截断，仅在实时校验中提示错误并拦截提交。"
            />
            <FaqTile
              no={7}
              q="上传提示「容量不足」？"
              a="单次压缩包上限 50 MB、解压后 100 MB、最多 50 个文件；单账号汇报存储上限 2 GB，游客体验合计上限 1 GB，全站达到 20 GB 时暂停上传。超限后可在首页删除不再需要的旧汇报以释放空间。"
            />
            <FaqTile
              no={8}
              q="部分图片本地预览正常，上传后无法加载？"
              a="请确认图片已放入汇报包，并使用相对路径（如 ./images/a.png），勿使用以 / 开头的路径或外链。同时核对文件名与引用处大小写完全一致，且 ZIP 未多套一层外层文件夹。"
            />
          </div>
        </section>
      </div>
    </main>
  );
}
