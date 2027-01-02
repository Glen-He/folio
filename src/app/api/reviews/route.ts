import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { createInput } from "@/features/reviews/review-input";
import { readJsonObject } from "@/app/api/json-object";
import { createReview, listReportReviews } from "@/features/reviews/review-store";
import { setReviewUnlockCookie, withReviewRoute } from "@/features/reviews/review-http";

export const GET = traceRoute("GET /api/reviews", async function GET(req: Request) {
  return withReviewRoute(req, {}, async ({ ctx, getCookie }) => {
    const reviews = await listReportReviews(ctx, getCookie);
    return Response.json({ reviews }, { headers: { "Cache-Control": "no-store" } });
  });
});

export const POST = traceRoute("POST /api/reviews", async function POST(req: Request) {
  return withReviewRoute(req, { write: true }, async ({ ctx }) => {
    const id = readOperationId(req);
    if (id instanceof Response) return id;
    const body = await readJsonObject(req, createInput);
    if (body instanceof Response) return body;
    const created = await createReview(ctx, body, id);
    if (created.hasPassword) {
      await setReviewUnlockCookie(req, created.review.code, created.review.id, created.accessEpoch);
    }
    return Response.json(
      { review: created.review },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  });
});
