import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/infrastructure/database/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/infrastructure/database/client")>(),
  db: { query: mocked.query },
}));

import { getOpenReviewCountsForReports } from "./review-store";

describe("getOpenReviewCountsForReports", () => {
  beforeEach(() => mocked.query.mockReset());

  it("空报告列表直接返回空 Map 且不查询数据库", async () => {
    const res = await getOpenReviewCountsForReports([], {
      includeOwnerOnly: false,
    });
    expect(res.size).toBe(0);
    expect(mocked.query).not.toHaveBeenCalled();
  });

  it("去重报告 ID 并按访客/作者权限透传 owner_only 过滤条件", async () => {
    mocked.query.mockResolvedValueOnce({
      rows: [
        { report_id: "rep-1", open_count: "3" },
        { report_id: "rep-2", open_count: "1" },
      ],
    });

    const visitorCounts = await getOpenReviewCountsForReports(
      ["rep-1", "rep-1", "", "rep-2"],
      { includeOwnerOnly: false },
    );

    expect(visitorCounts.get("rep-1")).toBe(3);
    expect(visitorCounts.get("rep-2")).toBe(1);
    expect(mocked.query).toHaveBeenCalledWith(
      expect.stringContaining("rev.owner_only = FALSE"),
      [["rep-1", "rep-2"], false],
    );

    mocked.query.mockResolvedValueOnce({
      rows: [{ report_id: "rep-1", open_count: "5" }],
    });
    const ownerCounts = await getOpenReviewCountsForReports(["rep-1"], {
      includeOwnerOnly: true,
    });
    expect(ownerCounts.get("rep-1")).toBe(5);
    expect(mocked.query).toHaveBeenLastCalledWith(expect.any(String), [
      ["rep-1"],
      true,
    ]);
  });
});
