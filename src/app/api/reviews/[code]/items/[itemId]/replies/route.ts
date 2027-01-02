import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { replyInput } from "@/features/reviews/review-input";
import { readJsonObject } from "@/app/api/json-object";
import { createReviewReply } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export const POST = traceRoute(
  "POST /api/reviews/[code]/items/[itemId]/replies",
  async function POST(req: Request, { params }: { params: Promise<{ code: string; itemId: string }> }) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code, itemId } = await params;
      const id = readOperationId(req);
      if (id instanceof Response) return id;
      const body = await readJsonObject(req, replyInput);
      if (body instanceof Response) return body;
      const reply = await createReviewReply(
        ctx,
        code,
        itemId,
        { body: body.body, authorName: body.authorName },
        getCookie,
        id,
      );
      return Response.json({ reply }, { status: 201, headers: { "Cache-Control": "no-store" } });
    });
  },
);
