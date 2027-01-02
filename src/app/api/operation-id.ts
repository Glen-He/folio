import { correlateOperation } from "@/infrastructure/logging/logger";
import { z } from "zod";

export function readOperationId(request: Request) {
  const key = z.uuid().safeParse(request.headers.get("Idempotency-Key"));
  if (key.success) correlateOperation(key.data);
  return key.success ? key.data : Response.json({ error: "请提供有效的操作编号" }, { status: 400 });
}
