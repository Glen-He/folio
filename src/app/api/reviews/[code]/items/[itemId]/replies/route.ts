import { readJsonObject } from "@/app/api/json-object";
import { createReviewReply } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string; itemId: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code, itemId } = await params;
    const body = await readJsonObject(req);
    if (body instanceof Response) return body;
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
