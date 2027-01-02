import { traceRoute } from "@/infrastructure/logging/trace-route";
import { withReviewRoute } from "@/features/reviews/review-http";
import { listPendingReviews } from "@/features/reviews/review-store";

export const GET = traceRoute("GET /api/reviews/pending", function GET(req: Request) {
  return withReviewRoute(req, {}, async ({ ctx, getCookie }) =>
    Response.json(
      { reviews: await listPendingReviews(ctx, getCookie) },
      { headers: { "Cache-Control": "no-store" } },
    ),
  );
});
