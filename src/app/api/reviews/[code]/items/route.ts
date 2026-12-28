import { createReviewItem } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const item = await createReviewItem(
      ctx,
      code,
      {
        anchorType: body.anchorType,
        anchorPayload: body.anchorPayload,
        category: body.category,
        body: body.body,
      },
      getCookie,
    );
    return Response.json(
      { item },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  });
}
