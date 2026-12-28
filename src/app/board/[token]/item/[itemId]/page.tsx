import {
  BoardReportView,
  type BoardReportRenderProps,
} from "@/features/sharing/board-report-view";
import {
  isValidReviewCode,
  issueReviewAccessToken,
} from "@/features/reviews/review-access";
import { ReportReviewViewer } from "@/features/reviews/ui/report-review-viewer";

export default async function ShareBoardReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string; itemId: string }>;
  searchParams: Promise<{
    r?: string | string[];
    ri?: string | string[];
    reviews?: string | string[];
  }>;
}) {
  const { token, itemId } = await params;
  const { r, ri, reviews } = await searchParams;
  const rawCode = typeof r === "string" ? r.trim() : "";
  const initialReviewCode = isValidReviewCode(rawCode) ? rawCode : null;
  const rawItem = typeof ri === "string" ? ri.trim() : "";
  const initialItemId =
    rawItem.length > 0 && rawItem.length <= 64 ? rawItem : null;
  const initialOpenDrawer = reviews === "1";

  return (
    <BoardReportView
      token={token}
      itemId={itemId}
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
