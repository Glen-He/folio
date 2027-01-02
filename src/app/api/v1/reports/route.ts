import { traceRoute } from "@/infrastructure/logging/trace-route";
import { readOperationId } from "@/app/api/operation-id";
import { submitReportRequest } from "@/features/reports/upload/report-endpoint";
import { authenticatePublisher } from "@/features/account/api-publisher";

export const POST = traceRoute("POST /api/v1/reports", async function POST(req: Request) {
  const user = await authenticatePublisher(req);
  if (user instanceof Response) return user;
  const id = readOperationId(req);
  if (id instanceof Response) return id;
  return submitReportRequest(req, user.id, id);
});
