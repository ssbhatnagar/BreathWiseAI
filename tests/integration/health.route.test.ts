/**
 * @jest-environment node
 */
import * as healthService from "@/backend/services/health.service";
import { GET } from "@/app/api/health/route";
import { ValidationError } from "@/shared/utils/errors";

jest.mock("@/backend/services/health.service", () => {
  const actual = jest.requireActual("@/backend/services/health.service");
  return {
    __esModule: true,
    ...actual,
    getHealthStatus: jest.fn((...args: Parameters<typeof actual.getHealthStatus>) =>
      actual.getHealthStatus(...args)
    ),
  };
});

describe("GET /api/health integration", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it("returns 200 OK with standardized success envelope and no-store cache header", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      ok: true,
      data: {
        status: "ok",
        service: "BreatheWise AI",
        timestamp: expect.any(String),
      },
    });
    expect(Number.isNaN(Date.parse(body.data.timestamp))).toBe(false);
  });

  it("returns mapped operational error envelope when service throws AppError", async () => {
    jest
      .mocked(healthService.getHealthStatus)
      .mockImplementationOnce(() => {
        throw new ValidationError("Invalid environment configuration");
      });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid environment configuration",
      },
    });
  });

  it("returns sanitized 500 error envelope when service throws unexpected Error", async () => {
    jest
      .mocked(healthService.getHealthStatus)
      .mockImplementationOnce(() => {
        throw new Error("Sensitive internal host error");
      });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });
    expect(JSON.stringify(body)).not.toContain("Sensitive internal");
  });
});
