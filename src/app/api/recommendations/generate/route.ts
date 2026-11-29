import { generateCoordinatedPillarBundle } from "@/backend/services/pillar-bundle.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Stage 1 coordinated recommendation endpoint: generates P1, P2, and P3 recommendations
 * in a single validated Gemini call with fail-closed deterministic fallback.
 */
export const POST = withApiErrorHandling(async (request: Request) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Invalid JSON request body.");
  }

  const data = await generateCoordinatedPillarBundle(body);

  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
