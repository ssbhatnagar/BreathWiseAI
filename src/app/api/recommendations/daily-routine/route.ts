import { buildDailyRoutinePlan } from "@/backend/services/daily-routine.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Server-side P1-C deterministic daily routine recommendation endpoint.
 * Reuses P1-A outdoor telemetry resolution without persisting client data.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }

  const data = await buildDailyRoutinePlan(body);

  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
