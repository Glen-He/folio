import { traceRoute } from "@/infrastructure/logging/trace-route";
import { updateInput } from "@/features/reviews/review-input";
import { readJsonObject } from "@/app/api/json-object";
import { deleteReview, getReviewDetail, updateReview } from "@/features/reviews/review-store";
import {
  clearReviewUnlockCookie,
  setReviewUnlockCookie,
  withReviewRoute,
} from "@/features/reviews/review-http";

export const GET = traceRoute(
  "GET /api/reviews/[code]",
  async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
    return withReviewRoute(req, {}, async ({ ctx, getCookie }) => {
      const { code } = await params;
      const result = await getReviewDetail(ctx, code, getCookie);
      return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    });
  },
);

export const PATCH = traceRoute(
  "PATCH /api/reviews/[code]",
  async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code } = await params;
      const body = await readJsonObject(req, updateInput);
      if (body instanceof Response) return body;
      const updated = await updateReview(ctx, code, body, getCookie);
      if (updated.passcodeChanged) {
        if (updated.hasPassword) {
          await setReviewUnlockCookie(req, updated.review.code, updated.review.id, updated.accessEpoch);
        } else {
          await clearReviewUnlockCookie(req, updated.review.code);
        }
      }
      return Response.json({ review: updated.review }, { headers: { "Cache-Control": "no-store" } });
    });
  },
);

export const DELETE = traceRoute(
  "DELETE /api/reviews/[code]",
  async function DELETE(req: Request, { params }: { params: Promise<{ code: string }> }) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code } = await params;
      await deleteReview(ctx, code, getCookie);
      await clearReviewUnlockCookie(req, code);
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    });
  },
);
