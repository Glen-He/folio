import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { db } from "@/infrastructure/database/client";
import { serverEnv } from "@/infrastructure/environment/server";
import {
  clearSecurityFailures,
  consumeSharedRateLimit,
  isSecurityRateLimited,
  recordSecurityFailure,
} from "@/infrastructure/database/rate-limit";
import { getOptionalSession } from "@/features/session/session";
import {
  generateSharePasscode,
  hashSharePassword,
  isValidSharePasscode,
  verifySharePassword,
} from "@/features/sharing/report-share";
import { ReviewError } from "./review-errors";
import type { ReviewSourceKind } from "./review-types";

// ── 汇报审阅访问凭证（与 report-capability 同源设计，密钥严格隔离）──
//
// 权限流转：
// 1. 三个阅读入口（/view/[slug]、/share/[token]、/board/[token]/item/[itemId]）在服务端
//    完成登录态 / 分享密码门校验后，签发绑定报告版本与授权来源的 reviewAccessToken；
// 2. 每次调用 /api/reviews/** 都携带该 token，服务端验签后再回库核对实时状态
//    （报告存在、分享未暂停/未撤销/未过期、access_epoch 一致、作者会话仍有效）；
// 3. 加密审阅记录额外校验 review_<code> HttpOnly Cookie（作者登录态恒免密）。

export const REVIEW_ACCESS_HEADER = "x-surge-review-access";
const ACCESS_TTL_SEC = 12 * 60 * 60; // 12h：覆盖长会议与跨半日连续审阅
const AUTO_GENERATED_NAME_RE =
  /^user_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACCESS_VERSION = "rv2";
const REVIEW_CODE_RE = /^[a-z0-9]{8}$/;

export type ReviewAccessSource =
  | { kind: "owner"; userId: string }
  | { kind: "share"; id: string; epoch: number; preview?: boolean }
  | { kind: "board"; id: string; epoch: number };

export type ReviewAccessGrant = {
  reportId: string;
  revisionId: string;
  source: ReviewAccessSource;
  expiresAt: number;
};

export type AuthorizedReviewContext = {
  reportId: string;
  reportTitle: string;
  reportOwnerId: string;
  versionNumber: number;
  snapshotId: string;
  isOwner: boolean;
  ownerDisplayName: string;
  sourceKind: ReviewSourceKind;
  sourceId: string | null;
};

let accessKeyCache: Buffer | null = null;
let unlockKeyCache: Buffer | null = null;

function accessKey(): Buffer {
  if (accessKeyCache) return accessKeyCache;
  accessKeyCache = Buffer.from(
    hkdfSync(
      "sha256",
      serverEnv.BETTER_AUTH_SECRET,
      "surge-report-review-access",
      "v1",
      32,
    ),
  );
  return accessKeyCache;
}

function unlockKey(): Buffer {
  if (unlockKeyCache) return unlockKeyCache;
  unlockKeyCache = Buffer.from(
    hkdfSync(
      "sha256",
      serverEnv.SHARE_SECRET,
      "surge-report-review-unlock",
      "v1",
      32,
    ),
  );
  return unlockKeyCache;
}

function signAccess(payload: string): string {
  return createHmac("sha256", accessKey()).update(payload).digest("base64url");
}

/** 签发绑定报告版本、授权来源与截止时间的审阅访问令牌。 */
export function issueReviewAccessToken(
  reportId: string,
  revisionId: string,
  source: ReviewAccessSource,
  maxExpiresSec?: number,
): string {
  const now = Math.floor(Date.now() / 1000);
  let expires = now + ACCESS_TTL_SEC;
  if (maxExpiresSec !== undefined) {
    expires = Math.min(expires, maxExpiresSec);
  }
  const sourceId = source.kind === "owner" ? source.userId : source.id;
  const sourceEpoch = source.kind === "owner" ? 0 : source.epoch;
  const payload = `${ACCESS_VERSION}.${reportId}.${revisionId}.${source.kind === "share" && source.preview ? "preview" : source.kind}.${sourceId}.${sourceEpoch}.${expires}`;
  return `${Buffer.from(payload).toString("base64url")}.${signAccess(payload)}`;
}

/** 验签审阅访问令牌（恒时比较）；格式错误、签名不符或已过期返回 null。 */
export function verifyReviewAccessToken(
  token: string | null | undefined,
): ReviewAccessGrant | null {
  if (
    !token ||
    token.length > 512 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
  ) {
    return null;
  }
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  let payload: string;
  try {
    payload = Buffer.from(payloadB64, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (payload.length > 256) return null;
  const expect = Buffer.from(signAccess(payload));
  const got = Buffer.from(sig);
  if (expect.length !== got.length || !timingSafeEqual(expect, got)) {
    return null;
  }

  const parts = payload.split(".");
  if (parts.length !== 7 || parts[0] !== ACCESS_VERSION) return null;
  const [, reportId, revisionId, kind, sourceId, epochStr, expiresStr] = parts;
  const epoch = Number(epochStr);
  const expires = Number(expiresStr);
  if (
    !reportId ||
    !revisionId ||
    !sourceId ||
    !Number.isSafeInteger(epoch) ||
    epoch < 0 ||
    !Number.isSafeInteger(expires) ||
    expires <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }
  if (kind === "owner") {
    if (epoch !== 0) return null;
    return {
      reportId,
      revisionId,
      source: { kind: "owner", userId: sourceId },
      expiresAt: expires,
    };
  }
  if (kind === "preview")
    return {
      reportId,
      revisionId,
      source: { kind: "share", id: sourceId, epoch, preview: true },
      expiresAt: expires,
    };
  if (kind === "share" || kind === "board") {
    return {
      reportId,
      revisionId,
      source: { kind, id: sourceId, epoch },
      expiresAt: expires,
    };
  }
  return null;
}

/** 核对审阅访问令牌对应的实时数据库权限与登录态，失效时抛出 ACCESS_DENIED。 */
export async function authorizeReviewAccess(
  token: string | null | undefined,
): Promise<AuthorizedReviewContext> {
  const grant = verifyReviewAccessToken(token);
  if (!grant) {
    throw new ReviewError("ACCESS_DENIED");
  }

  const session = await getOptionalSession();

  if (grant.source.kind === "owner") {
    if (!session || session.user.id !== grant.source.userId) {
      throw new ReviewError("ACCESS_DENIED");
    }
  }

  const res = await db.query<{
    id: string;
    title: string;
    user_id: string;
    version_number: number;
    snapshot_id: string;
    revision_id: string;
    owner_name: string | null;
    owner_email: string;
  }>(
    `SELECT r.id, r.title, r.user_id, r.version_number, r.snapshot_id, r.revision_id,
            u.name AS owner_name, u.email AS owner_email
       FROM reports r
       JOIN "user" u ON u.id = r.user_id
      WHERE r.id = $1
        AND (
          ($2 = 'owner' AND r.user_id = $3)
          OR ($2 = 'share' AND EXISTS (
            SELECT 1 FROM report_shares s
             WHERE s.id = $3 AND s.report_id = r.id
               AND s.access_epoch = $4 AND s.disabled_at IS NULL
               AND (s.expires_at IS NULL OR s.expires_at > NOW())
          ))
          OR ($2 = 'board' AND EXISTS (
            SELECT 1 FROM share_board_items i
            JOIN share_boards b ON b.id = i.board_id
             WHERE i.access_id = $3 AND i.report_id = r.id
               AND b.access_epoch = $4 AND b.disabled_at IS NULL
               AND (b.expires_at IS NULL OR b.expires_at > NOW())
          ))
        )
      LIMIT 1`,
    [
      grant.reportId,
      grant.source.kind,
      grant.source.kind === "owner" ? grant.source.userId : grant.source.id,
      grant.source.kind === "owner" ? 0 : grant.source.epoch,
    ],
  );

  const row = res.rows[0];
  if (!row) {
    throw new ReviewError("ACCESS_DENIED");
  }

  // 上传时版本与快照原子轮换，旧标签页的坐标不能标到新版本上。
  if (row.revision_id !== grant.revisionId) {
    throw new ReviewError("REPORT_CHANGED");
  }

  // 登录态作者即使从分享链接打开，也自动识别为作者并免密查看全部审阅记录。
  const isOwner =
    Boolean(session && session.user.id === row.user_id) &&
    !(grant.source.kind === "share" && grant.source.preview);
  const rawName = row.owner_name?.trim();
  const emailPrefix = row.owner_email.split("@")[0]?.trim();
  const ownerDisplayName =
    rawName &&
    rawName !== row.owner_email &&
    !AUTO_GENERATED_NAME_RE.test(rawName)
      ? rawName.slice(0, 40)
      : (emailPrefix || "作者").slice(0, 40);

  return {
    reportId: row.id,
    reportTitle: row.title,
    reportOwnerId: row.user_id,
    versionNumber: row.version_number,
    snapshotId: row.snapshot_id,
    isOwner,
    ownerDisplayName,
    sourceKind: grant.source.kind,
    sourceId: grant.source.kind === "owner" ? null : grant.source.id,
  };
}

export function isValidReviewCode(code: string): boolean {
  return REVIEW_CODE_RE.test(code);
}

export function reviewUnlockCookieName(code: string): string {
  return `review_${code}`;
}

/** 派生单条审阅记录的解锁证明；修改或取消密码后 access_epoch 递增，旧证明立即失效。 */
export function reviewUnlockProof(
  reviewId: string,
  accessEpoch: number,
): string {
  return createHmac("sha256", unlockKey())
    .update(`review-unlock:${reviewId}:${accessEpoch}`)
    .digest("hex");
}

export function verifyReviewUnlockProof(
  reviewId: string,
  accessEpoch: number,
  proof: string | undefined,
): boolean {
  if (!proof || !/^[0-9a-f]{64}$/.test(proof)) return false;
  const expect = Buffer.from(reviewUnlockProof(reviewId, accessEpoch), "hex");
  const got = Buffer.from(proof, "hex");
  return got.length === expect.length && timingSafeEqual(expect, got);
}

/** 校验并规范化 4 位数字/字母密码（不区分大小写，统一转大写存储校验）。 */
export function normalizeReviewPasscode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  return isValidSharePasscode(upper) ? upper : null;
}

export function generateReviewPasscode(): string {
  return generateSharePasscode();
}

export async function hashReviewPasscode(passcode: string): Promise<string> {
  return hashSharePassword(passcode);
}

const UNLOCK_MAX_FAILURES = 5;
const UNLOCK_WINDOW_SEC = 10 * 60;

/** 校验 4 位审阅密码，带分布式防爆破限频（连错 5 次冷却 10 分钟）。 */
export async function verifyReviewPasscodeAttempt(input: {
  reviewId: string;
  ip: string;
  passcode: unknown;
  passwordHash: string;
}): Promise<void> {
  const subject = `${input.reviewId}:${input.ip}`;
  const pre = await isSecurityRateLimited(
    "review-unlock",
    subject,
    UNLOCK_MAX_FAILURES,
  );
  if (pre.limited) {
    throw new ReviewError("REVIEW_UNLOCK_RATE_LIMITED", {
      retryAfter: pre.retryAfter,
    });
  }

  const normalized = normalizeReviewPasscode(input.passcode);
  const ok =
    normalized !== null &&
    (await verifySharePassword(normalized, input.passwordHash));

  if (!ok) {
    const fail = await recordSecurityFailure(
      "review-unlock",
      subject,
      UNLOCK_MAX_FAILURES,
      UNLOCK_WINDOW_SEC,
    );
    if (fail.limited) {
      throw new ReviewError("REVIEW_UNLOCK_RATE_LIMITED", {
        retryAfter: fail.retryAfter,
      });
    }
    throw new ReviewError("REVIEW_PASSCODE_INVALID");
  }

  await clearSecurityFailures("review-unlock", subject);
}

/** 审阅写操作静默防刷限流（每 IP 每分钟最多 60 次写入）。 */
export async function enforceReviewWriteRateLimit(ip: string): Promise<void> {
  const res = await consumeSharedRateLimit("review-write", ip, 60, 60);
  if (!res.allowed) {
    throw new ReviewError("REVIEW_WRITE_RATE_LIMITED", {
      retryAfter: res.retryAfter,
    });
  }
}
