import { deleteReviewReply } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export async function DELETE(
  req: Request,
  {
    params,
  }: { params: Promise<{ code: string; itemId: string; replyId: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code, itemId, replyId } = await params;
    await deleteReviewReply(ctx, code, itemId, replyId, getCookie);
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
