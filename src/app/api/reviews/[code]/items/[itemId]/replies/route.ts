import { createReviewReply } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string; itemId: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code, itemId } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const reply = await createReviewReply(
      ctx,
      code,
      itemId,
      { body: body.body, authorName: body.authorName },
      getCookie,
    );
    return Response.json(
      { reply },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  });
}
