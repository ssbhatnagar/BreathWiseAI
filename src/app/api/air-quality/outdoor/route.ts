import { getAirQualityContext } from "@/backend/services/air-quality.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";
import { validateCoordinatesInput } from "@/shared/validators/location.validator";

export const dynamic = "force-dynamic";

function normalizeOptionalRegionLabel(
  value: unknown,
  field: "city" | "state"
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new ValidationError(`Invalid ${field}. Expected a string.`, { field });
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Server-side P1-A outdoor AQI integration route for both GPS (PRECISE)
 * and manual GeoNames city reference (CITY) coordinates.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }

  const { latitude, longitude } = validateCoordinatesInput(body);
  const record = body as Record<string, unknown>;
  const city = normalizeOptionalRegionLabel(record.city, "city");
  const state = normalizeOptionalRegionLabel(record.state, "state");

  const data = await getAirQualityContext({
    latitude,
    longitude,
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
  });

  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
