import { NextResponse } from "next/server";
import { HTTP_STATUS } from "@/shared/constants/app";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/shared/types/api";
import { isAppError } from "@/shared/utils/errors";

/**
 * Builds a standardized JSON success response for Route Handlers.
 */
export function createSuccessResponse<T>(
  data: T,
  status: number = HTTP_STATUS.OK,
  headers?: HeadersInit
): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json({ ok: true, data }, { status, headers });
}

/**
 * Builds a sanitized JSON error response, hiding internal details on unexpected errors.
 */
export function createErrorResponse(
  error: unknown
): NextResponse<ApiErrorResponse> {
  if (isAppError(error)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    },
    { status: HTTP_STATUS.INTERNAL_SERVER_ERROR }
  );
}

/**
 * Wraps an App Router handler with centralized error-to-response mapping.
 */
export function withApiErrorHandling<TArgs extends unknown[]>(
  handler: (...args: TArgs) => Promise<Response>
): (...args: TArgs) => Promise<Response> {
  return async (...args: TArgs): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return createErrorResponse(error);
    }
  };
}
