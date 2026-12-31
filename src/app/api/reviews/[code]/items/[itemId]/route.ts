import { readJsonObject } from "@/app/api/json-object";
import {
  deleteReviewItem,
  updateReviewItem,
} from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ code: string; itemId: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code, itemId } = await params;
    const body = await readJsonObject(req);
    if (body instanceof Response) return body;
    const item = await updateReviewItem(
      ctx,
      code,
      itemId,
      {
        body: body.body,
        category: body.category,
        resolution: body.resolution,
        anchorType: body.anchorType,
        anchorPayload: body.anchorPayload,
        reanchor: body.reanchor,
        undoReanchor: body.undoReanchor,
        expectedUpdate: body.expectedUpdate,
      },
      getCookie,
    );
    return Response.json(
      { item },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ code: string; itemId: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code, itemId } = await params;
    await deleteReviewItem(ctx, code, itemId, getCookie);
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
