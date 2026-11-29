import { generateOptimizedFinalPlan } from "@/backend/services/final-plan.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Stage 2 optimization endpoint: synthesizes selected P1, P2, and P3 recommendations
 * in one coordinated Gemini request with fail-closed deterministic fallback.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }

  const data = await generateOptimizedFinalPlan(body);

  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
