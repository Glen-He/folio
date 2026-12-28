import { checkShareLookupRate } from "@/features/sharing/share-lookup-rate";
import { ShareLookupNotice } from "@/features/sharing/share-lookup-notice";
import {
  BoardReportView,
  type BoardReportRenderProps,
} from "@/features/sharing/board-report-view";
import { cookies, headers } from "next/headers";
import {
  findValidShare,
  verifyUnlockProof,
  shouldCountView,
  incrementShareView,
} from "@/features/sharing/report-share";
import { clientIp } from "@/infrastructure/security/client-ip";
import {
  issueCapability,
  reportBridgeToken,
} from "@/features/reports/report-capability";
import { SharePasswordGate } from "@/features/sharing/share-password-gate";
import { after } from "next/server";
import { logger } from "@/infrastructure/logging/logger";
import {
  reportDocumentUrl,
  reportSnapshotDownloadUrl,
} from "@/features/reports/serving/report-origin";
import { getOptionalSession } from "@/features/session/session";
import { resolveCustomDisplayName } from "@/features/account/profile-display";
import {
  isValidReviewCode,
  issueReviewAccessToken,
} from "@/features/reviews/review-access";
import { ReportReviewViewer } from "@/features/reviews/ui/report-review-viewer";
import { IconClose } from "@/shared/ui/icons";

// 分享落地页（无需登录）：
// - token 无效 / 已过期 → 失效提示页
// - 有密码且未解锁 → 密码门（客户端组件）
// - 其余 → 验证通过后签发 capability 与审阅访问凭证，iframe 指向 /report/<cap>/report.html
export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{
    preview?: string;
    item?: string | string[];
    r?: string | string[];
    ri?: string | string[];
    reviews?: string | string[];
  }>;
}) {
  const { token } = await params;
  const { item, r, ri, preview, reviews } = await searchParams;
  const rawCode = typeof r === "string" ? r.trim() : "";
  const initialReviewCode = isValidReviewCode(rawCode) ? rawCode : null;
  const rawItem = typeof ri === "string" ? ri.trim() : "";
  const initialItemId =
    rawItem.length > 0 && rawItem.length <= 64 ? rawItem : null;
  const initialOpenDrawer = reviews === "1";

  if (item !== undefined) {
    return (
      <BoardReportView
        token={token}
        itemId={typeof item === "string" ? item : ""}
        landing
        renderViewer={async (props: BoardReportRenderProps) => {
          const reviewAccessToken = issueReviewAccessToken(
            props.reportId,
            props.revisionId,
            {
              kind: "board",
              id: props.membershipAccessId,
              epoch: props.boardAccessEpoch,
            },
            props.boardExpiresAt
              ? Math.floor(props.boardExpiresAt.getTime() / 1000)
              : undefined,
          );
          return (
            <ReportReviewViewer
              key={props.revisionId}
              projectReports={props.projectReports}
              revisionId={props.revisionId}
              displayMode={props.displayMode}
              src={props.src}
              title={props.title}
              bridgeToken={props.bridgeToken}
              downloadUrl={props.downloadUrl}
              downloadTitle={props.downloadTitle}
              headerSlot={props.headerSlot}
              reviewAccessToken={reviewAccessToken}
              isOwner={props.isOwner}
              initialReviewCode={initialReviewCode}
              initialItemId={initialItemId}
              initialOpenDrawer={initialOpenDrawer}
            />
          );
        }}
      />
    );
  }
  const ip = clientIp(await headers());
  const lookupRate = await checkShareLookupRate(ip, token);
  if (!lookupRate.allowed)
    return <ShareLookupNotice retryAfter={lookupRate.retryAfter} />;
  const found = await findValidShare(token);

  if (!found) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-[var(--page-bg)] px-6 py-12">
        <div className="status-card text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-sunken)] text-[var(--icon-muted)]">
            <IconClose className="h-6 w-6" />
          </div>
          <h1 className="type-section-title text-[var(--text-primary)]">
            链接无效或已失效
          </h1>
          <p className="mt-2 type-body text-[var(--text-secondary)]">
            该分享链接不存在或已过期，请联系分享者获取新链接。
          </p>
        </div>
      </main>
    );
  }
  const session = await getOptionalSession();
  const ownerSession = session?.user.id === found.ownerId;
  const asVisitor = ownerSession && preview === "1";
  const isOwner = ownerSession && !asVisitor;

  // 密码校验（cookie 里必须有本 token 的有效 HMAC 证明）
  if (found.share.password_hash && !isOwner) {
    const jar = await cookies();
    const proof = jar.get(`share_${token}`)?.value;
    if (
      !verifyUnlockProof(
        `share:${token}:${found.share.id}:${found.share.access_epoch}`,
        proof,
      )
    ) {
      return (
        <SharePasswordGate
          token={token}
          title={found.reportTitle}
          target="report"
        />
      );
    }
  }

  // 浏览量统计（密码通过后）：同 IP 同 token 1 小时内只计 1 次（防刷）
  if (!ownerSession && (await shouldCountView(token, ip).catch(() => false))) {
    after(async () => {
      await incrementShareView(token).catch((error) => {
        logger.warn(
          "share-view",
          "failed to record share view",
          error as Error,
        );
      });
    });
  }

  const maxExpiresSec = found.share.expires_at
    ? Math.floor(found.share.expires_at.getTime() / 1000)
    : undefined;

  const capability = issueCapability(
    found.reportId,
    found.revisionId,
    found.capabilityEpoch,
    { kind: "share", id: found.share.id, epoch: found.share.access_epoch },
    maxExpiresSec,
  );

  const reviewAccessToken = issueReviewAccessToken(
    found.reportId,
    found.revisionId,
    {
      kind: "share",
      id: found.share.id,
      epoch: found.share.access_epoch,
      preview: asVisitor,
    },
    maxExpiresSec,
  );

  return (
    <ReportReviewViewer
      key={found.revisionId}
      revisionId={found.revisionId}
      displayMode={found.displayMode}
      src={reportDocumentUrl(capability)}
      title={found.reportTitle}
      bridgeToken={reportBridgeToken(capability)}
      downloadUrl={reportSnapshotDownloadUrl(capability)}
      downloadTitle={`下载当前版本离线包（v${found.versionNumber} · ${found.snapshotId}）`}
      reviewAccessToken={reviewAccessToken}
      isOwner={isOwner}
      defaultReviewerName={
        asVisitor ? "" : (resolveCustomDisplayName(session?.user.name) ?? "")
      }
      initialReviewCode={initialReviewCode}
      initialItemId={initialItemId}
      initialOpenDrawer={initialOpenDrawer}
      headerSlot={
        found.displayMode === "frame" ? (
          <header className="rpt-sys-head">
            <h1 className="rpt-sys-title">{found.reportTitle}</h1>
          </header>
        ) : null
      }
    />
  );
}
