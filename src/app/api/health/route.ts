import { getHealthStatus } from "@/backend/services/health.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";

export const dynamic = "force-dynamic";

/**
 * Standardized Foundation health-check endpoint.
 */
export const GET = withApiErrorHandling(async () => {
  const health = getHealthStatus();
  return createSuccessResponse(health, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
