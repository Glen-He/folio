import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { itemInput } from "@/features/reviews/review-input";
import { readJsonObject } from "@/app/api/json-object";
import { createReviewItem } from "@/features/reviews/review-store";
import { withReviewRoute } from "@/features/reviews/review-http";

export const POST = traceRoute(
  "POST /api/reviews/[code]/items",
  async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
    return withReviewRoute(req, { write: true }, async ({ ctx, getCookie }) => {
      const { code } = await params;
      const id = readOperationId(req);
      if (id instanceof Response) return id;
      const body = await readJsonObject(req, itemInput);
      if (body instanceof Response) return body;
      const item = await createReviewItem(ctx, code, body, getCookie, id);
      return Response.json({ item }, { status: 201, headers: { "Cache-Control": "no-store" } });
    });
  },
);
