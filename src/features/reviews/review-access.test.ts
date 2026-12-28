import { describe, expect, it, vi } from "vitest";
import {
  authorizeReviewAccess,
  isValidReviewCode,
  issueReviewAccessToken,
  normalizeReviewPasscode,
  reviewUnlockProof,
  verifyReviewAccessToken,
  verifyReviewUnlockProof,
} from "./review-access";

vi.mock("@/features/session/session", () => ({
  getOptionalSession: async () => null,
}));
const query = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/database/client", () => ({ db: { query } }));

describe("review-access", () => {
  it("分享面板已打开旧版时，不把旧坐标写入新快照", async () => {
    const token = issueReviewAccessToken("rep-3", "rev-a", {
      kind: "board",
      id: "member",
      epoch: 1,
    });
    const row = {
      id: "rep-3",
      revision_id: "rev-a",
      version_number: 3,
      snapshot_id: "s3",
      owner_email: "test@example.com",
    };
    query.mockResolvedValueOnce({ rows: [row] });
    await expect(authorizeReviewAccess(token)).resolves.toMatchObject({
      versionNumber: 3,
      snapshotId: "s3",
    });
    query.mockResolvedValueOnce({
      rows: [{ ...row, revision_id: "rev-b", version_number: 4 }],
    });
    await expect(authorizeReviewAccess(token)).rejects.toMatchObject({
      code: "REPORT_CHANGED",
    });
  });

  it("审阅访问令牌往返校验并拒绝篡改与过期", () => {
    const ownerTok = issueReviewAccessToken("rep-1", "rev-1", {
      kind: "owner",
      userId: "user-1",
    });
    const parsedOwner = verifyReviewAccessToken(ownerTok);
    expect(parsedOwner?.revisionId).toBe("rev-1");
    expect(parsedOwner?.reportId).toBe("rep-1");
    expect(parsedOwner?.source).toEqual({ kind: "owner", userId: "user-1" });

    const shareExp = Math.floor(Date.now() / 1000) + 300;
    const shareTok = issueReviewAccessToken(
      "rep-2",
      "rev-2",
      { kind: "share", id: "share-9", epoch: 3 },
      shareExp,
    );
    const parsedShare = verifyReviewAccessToken(shareTok);
    expect(parsedShare?.revisionId).toBe("rev-2");
    expect(parsedShare?.source).toEqual({
      kind: "share",
      id: "share-9",
      epoch: 3,
    });
    expect(parsedShare?.expiresAt).toBe(shareExp);

    // 篡改签名或 payload 必须拒绝
    expect(verifyReviewAccessToken(`${shareTok}a`)).toBeNull();
    const [b64, sig] = shareTok.split(".");
    const raw = Buffer.from(b64!, "base64url").toString("utf8");
    const forged =
      Buffer.from(raw.replace("share.share-9.3", "owner.user-1.0")).toString(
        "base64url",
      ) +
      "." +
      sig;
    expect(verifyReviewAccessToken(forged)).toBeNull();

    // 过期后验证失败
    const spy = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.now() + 13 * 60 * 60 * 1000);
    expect(verifyReviewAccessToken(ownerTok)).toBeNull();
    spy.mockRestore();
  });

  it("单条审阅记录的解锁证明随 access_epoch 轮换失效", () => {
    const proof = reviewUnlockProof("rev-1", 0);
    expect(verifyReviewUnlockProof("rev-1", 0, proof)).toBe(true);
    expect(verifyReviewUnlockProof("rev-1", 1, proof)).toBe(false);
    expect(verifyReviewUnlockProof("rev-2", 0, proof)).toBe(false);
    expect(verifyReviewUnlockProof("rev-1", 0, "not-a-valid-hex")).toBe(false);
  });

  it("规范化 4 位审阅密码与短码格式", () => {
    expect(normalizeReviewPasscode("ab12")).toBe("AB12");
    expect(normalizeReviewPasscode(" 2026 ")).toBe("2026");
    expect(normalizeReviewPasscode("123")).toBeNull();
    expect(normalizeReviewPasscode("12345")).toBeNull();
    expect(normalizeReviewPasscode("12-4")).toBeNull();

    expect(isValidReviewCode("k9m2p7q4")).toBe(true);
    expect(isValidReviewCode("INVALID!")).toBe(false);
  });
});
