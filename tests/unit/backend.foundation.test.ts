/**
 * @jest-environment node
 */
import { getServerEnv } from "@/backend/validators/env";
import { getHealthStatus } from "@/backend/services/health.service";
import {
  createErrorResponse,
  createSuccessResponse,
} from "@/backend/utils/api-response";
import { ValidationError } from "@/shared/utils/errors";

describe("getServerEnv", () => {
  it("returns defaults when APP_NAME is unset and NODE_ENV is valid", () => {
    const env = getServerEnv({ NODE_ENV: "production" });
    expect(env).toEqual({
      nodeEnv: "production",
      appName: "BreatheWise AI",
    });
  });

  it("defaults nodeEnv to development when NODE_ENV is undefined and trims APP_NAME", () => {
    const env = getServerEnv({ APP_NAME: "  BreatheWise Custom  " });
    expect(env).toEqual({
      nodeEnv: "development",
      appName: "BreatheWise Custom",
    });
  });

  it("throws ValidationError for invalid NODE_ENV", () => {
    expect(() => getServerEnv({ NODE_ENV: "staging" })).toThrow(ValidationError);
  });

  it("throws ValidationError for blank or overly long APP_NAME", () => {
    expect(() => getServerEnv({ NODE_ENV: "test", APP_NAME: "   " })).toThrow(
      ValidationError
    );
    expect(() =>
      getServerEnv({ NODE_ENV: "test", APP_NAME: "A".repeat(81) })
    ).toThrow(ValidationError);
  });
});

describe("getHealthStatus", () => {
  it("returns ok status, service name, and valid ISO timestamp", () => {
    const result = getHealthStatus();

    expect(result.status).toBe("ok");
    expect(result.service).toBe("BreatheWise AI");
    expect(typeof result.timestamp).toBe("string");
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });
});

describe("api-response helpers", () => {
  it("builds standardized success JSON responses", async () => {
    const response = createSuccessResponse({ hello: "world" }, 200, {
      "Cache-Control": "no-store",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      ok: true,
      data: { hello: "world" },
    });
  });

  it("maps AppError to its HTTP status and structured error envelope", async () => {
    const response = createErrorResponse(
      new ValidationError("Bad field", { field: "location" })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Bad field",
        details: { field: "location" },
      },
    });
  });

  it("sanitizes unknown errors and non-Error throwables to HTTP 500 without leaking internals", async () => {
    const errResponse = createErrorResponse(
      new Error("Secret DB connection string")
    );
    const errBody = await errResponse.json();

    expect(errResponse.status).toBe(500);
    expect(errBody).toEqual({
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });
    expect(JSON.stringify(errBody)).not.toContain("Secret DB");

    const strResponse = createErrorResponse("raw string failure");
    expect(strResponse.status).toBe(500);
    expect(await strResponse.json()).toEqual({
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });
  });
});
