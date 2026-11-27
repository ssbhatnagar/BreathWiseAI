import { searchCitiesByQuery } from "@/backend/services/city-search.service";
import {
  createSuccessResponse,
  withApiErrorHandling,
} from "@/backend/utils/api-response";
import { HTTP_STATUS } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Server-side city-only autosuggest endpoint forwarding validated queries to Mappls
 * without exposing API credentials or upstream errors.
 */
export const GET = withApiErrorHandling(async (request: Request) => {
  const { searchParams } = new URL(request.url);
  const queries = searchParams.getAll("query");

  if (queries.length > 1) {
    throw new ValidationError("Duplicate query parameters are not allowed.", {
      field: "query",
    });
  }

  const data = await searchCitiesByQuery(queries[0]);
  return createSuccessResponse(data, HTTP_STATUS.OK, {
    "Cache-Control": "no-store",
  });
});
