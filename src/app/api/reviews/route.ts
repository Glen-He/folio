import { readJsonObject } from "@/app/api/json-object";
import {
  createReview,
  listReportReviews,
} from "@/features/reviews/review-store";
import {
  setReviewUnlockCookie,
  withReviewRoute,
} from "@/features/reviews/review-http";

export async function GET(req: Request) {
  return withReviewRoute(req, {}, async ({ ctx, getCookie }) => {
    const reviews = await listReportReviews(ctx, getCookie);
    return Response.json(
      { reviews },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function POST(req: Request) {
  return withReviewRoute(req, { write: true }, async ({ ctx }) => {
    const body = await readJsonObject(req);
    if (body instanceof Response) return body;
    const created = await createReview(ctx, {
      title: body.title,
      passcode: body.passcode,
      ownerOnly: body.ownerOnly,
      summary: body.summary,
      verdict: body.verdict,
      initialItem:
        body.initialItem && typeof body.initialItem === "object"
          ? (body.initialItem as {
              anchorType: unknown;
              anchorPayload: unknown;
              category?: unknown;
              body?: unknown;
            })
          : undefined,
    });
    if (created.hasPassword) {
      await setReviewUnlockCookie(
        req,
        created.review.code,
        created.review.id,
        created.accessEpoch,
      );
    }
    return Response.json(
      { review: created.review },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  });
}
