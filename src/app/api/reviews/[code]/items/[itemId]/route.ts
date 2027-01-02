import { traceRoute } from "@/infrastructure/logging/trace-route";
import { editInput } from "@/features/reviews/review-input";
import { readJsonObject } from "@/app/api/json-object";
import { deleteReviewItem, updateReviewItem } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export const PATCH = traceRoute(
  "PATCH /api/reviews/[code]/items/[itemId]",
  async function PATCH(req: Request, { params }: { params: Promise<{ code: string; itemId: string }> }) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code, itemId } = await params;
      const body = await readJsonObject(req, editInput);
      if (body instanceof Response) return body;
      const item = await updateReviewItem(ctx, code, itemId, body, getCookie);
      return Response.json({ item }, { headers: { "Cache-Control": "no-store" } });
    });
  },
);

export const DELETE = traceRoute(
  "DELETE /api/reviews/[code]/items/[itemId]",
  async function DELETE(
    req: Request,
    { params }: { params: Promise<{ code: string; itemId: string }> },
  ) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code, itemId } = await params;
      await deleteReviewItem(ctx, code, itemId, getCookie);
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    });
  },
);
