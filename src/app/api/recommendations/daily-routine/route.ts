import { buildAiEnhancedDailyRoutinePlan } from "@/backend/services/gemini-routine.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Server-side daily routine recommendation endpoint combining P1-C deterministic grounding
 * with optional P1-D Gemini AI personalization and mandatory fail-closed fallback.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }

  const data = await buildAiEnhancedDailyRoutinePlan(body);

  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
