import { traceRoute } from "@/infrastructure/logging/trace-route";
import { deleteReviewReply } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export const DELETE = traceRoute(
  "DELETE /api/reviews/[code]/items/[itemId]/replies/[replyId]",
  async function DELETE(
    req: Request,
    { params }: { params: Promise<{ code: string; itemId: string; replyId: string }> },
  ) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code, itemId, replyId } = await params;
      await deleteReviewReply(ctx, code, itemId, replyId, getCookie);
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    });
  },
);
