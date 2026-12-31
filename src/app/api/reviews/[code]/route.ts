import { readJsonObject } from "@/app/api/json-object";
import {
  deleteReview,
  getReviewDetail,
  updateReview,
} from "@/features/reviews/review-store";
import {
  clearReviewUnlockCookie,
  setReviewUnlockCookie,
  withReviewRoute,
} from "@/features/reviews/review-http";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  return withReviewRoute(req, {}, async ({ ctx, getCookie }) => {
    const { code } = await params;
    const result = await getReviewDetail(ctx, code, getCookie);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code } = await params;
    const body = await readJsonObject(req);
    if (body instanceof Response) return body;
    const updated = await updateReview(
      ctx,
      code,
      {
        title: body.title,
        summary: body.summary,
        verdict: body.verdict,
        passcode:
          body.passcode === null || typeof body.passcode === "string"
            ? body.passcode
            : undefined,
        locked: body.locked,
        ownerOnly: body.ownerOnly,
      },
      getCookie,
    );
    if (updated.passcodeChanged) {
      if (updated.hasPassword) {
        await setReviewUnlockCookie(
          req,
          updated.review.code,
          updated.review.id,
          updated.accessEpoch,
        );
      } else {
        await clearReviewUnlockCookie(req, updated.review.code);
      }
    }
    return Response.json(
      { review: updated.review },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
    const { code } = await params;
    await deleteReview(ctx, code, getCookie);
    await clearReviewUnlockCookie(req, code);
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
