import { traceRoute } from "@/infrastructure/logging/trace-route";
import { auth } from "@/features/auth/auth";
import { toNextJsHandler } from "better-auth/next-js";
const authHandlers = toNextJsHandler(auth);
export const GET = traceRoute("GET /api/auth/[...all]", authHandlers.GET);
export const POST = traceRoute("POST /api/auth/[...all]", authHandlers.POST);
