import { traceRoute } from "@/infrastructure/logging/trace-route";
import { unlockInput } from "@/features/reviews/review-input";
import { readJsonObject } from "@/app/api/json-object";
import {
  reviewUnlockCookieName,
  reviewUnlockProof,
  verifyReviewPasscodeAttempt,
} from "@/features/reviews/review-access";
import { getReviewDetail, getReviewForUnlock } from "@/features/reviews/review-store";
import { setReviewUnlockCookie, withReviewRoute } from "@/features/reviews/review-http";

export const POST = traceRoute(
  "POST /api/reviews/[code]/unlock",
  async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
    return withReviewRoute(req, {}, async ({ ctx, ip, getCookie }) => {
      const { code } = await params;
      const target = await getReviewForUnlock(ctx, code);
      const body = await readJsonObject(req, unlockInput);
      if (body instanceof Response) return body;

      let nextGetCookie = getCookie;
      if (target.passwordHash && !ctx.isOwner) {
        await verifyReviewPasscodeAttempt({
          reviewId: target.id,
          ip,
          passcode: body.passcode,
          passwordHash: target.passwordHash,
        });
        await setReviewUnlockCookie(req, target.code, target.id, target.accessEpoch);
        const cookieName = reviewUnlockCookieName(target.code);
        const freshProof = reviewUnlockProof(target.id, target.accessEpoch);
        nextGetCookie = (name: string) => (name === cookieName ? freshProof : getCookie(name));
      }

      const detail = await getReviewDetail(ctx, code, nextGetCookie);
      return Response.json({ review: detail.review }, { headers: { "Cache-Control": "no-store" } });
    });
  },
);
