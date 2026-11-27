import { geocodeManualCity } from "@/backend/services/manual-geocode.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Server-side manual city geocoding endpoint using GeoNames Search API
 * without leaking GeoNames username or upstream details to the browser.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }

  const data = await geocodeManualCity(body);
  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
