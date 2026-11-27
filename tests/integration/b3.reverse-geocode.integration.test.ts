/**
 * @jest-environment node
 */
import * as mapplsProvider from "@/backend/providers/mappls.provider";
import { POST } from "@/app/api/location/reverse-geocode/route";
import { enrichGpsLocationWithMetadata } from "@/frontend/services/reverse-geocode.client";
import type { GpsUserLocation } from "@/shared/types/location";

jest.mock("@/backend/providers/mappls.provider", () => {
  const actual = jest.requireActual("@/backend/providers/mappls.provider");
  return {
    __esModule: true,
    ...actual,
    reverseGeocodeWithMappls: jest.fn(
      (...args: Parameters<typeof actual.reverseGeocodeWithMappls>) =>
        actual.reverseGeocodeWithMappls(...args)
    ),
  };
});

describe("P1-B B3: Reverse Geocode API & B2 GPS Integration (Scenarios 28–30)", () => {
  const originalKey = process.env.MAPPLS_REST_KEY;

  beforeEach(() => {
    process.env.MAPPLS_REST_KEY = "test-only-mappls-integration-key";
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.MAPPLS_REST_KEY;
    } else {
      process.env.MAPPLS_REST_KEY = originalKey;
    }
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  function makeJsonRequest(body: unknown): Request {
    return new Request("http://localhost:3000/api/location/reverse-geocode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  describe("POST /api/location/reverse-geocode route", () => {
    it("returns 200 resolved response with original validated coordinates", async () => {
      jest
        .mocked(mapplsProvider.reverseGeocodeWithMappls)
        .mockResolvedValueOnce({
          status: "resolved",
          metadata: {
            city: "New Delhi",
            state: "Delhi",
            district: "New Delhi",
          },
        });

      const response = await POST(
        makeJsonRequest({ latitude: 28.6139, longitude: 77.209 })
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(body).toEqual({
        ok: true,
        data: {
          resolutionStatus: "resolved",
          source: "gps",
          coordinates: {
            latitude: 28.6139,
            longitude: 77.209,
          },
          metadata: {
            city: "New Delhi",
            state: "Delhi",
            district: "New Delhi",
          },
        },
      });
    });

    it("returns 400 VALIDATION_ERROR on invalid JSON or invalid coordinates without invoking Mappls", async () => {
      const badJsonRes = await POST(makeJsonRequest("{bad-json"));
      expect(badJsonRes.status).toBe(400);
      const badJsonBody = await badJsonRes.json();
      expect(badJsonBody.ok).toBe(false);
      expect(badJsonBody.error.code).toBe("VALIDATION_ERROR");

      const badCoordsRes = await POST(
        makeJsonRequest({ latitude: 95, longitude: 77.209 })
      );
      expect(badCoordsRes.status).toBe(400);
      const badCoordsBody = await badCoordsRes.json();
      expect(badCoordsBody.ok).toBe(false);
      expect(badCoordsBody.error.code).toBe("VALIDATION_ERROR");
      expect(mapplsProvider.reverseGeocodeWithMappls).not.toHaveBeenCalled();
    });

    it("returns safe 200 unavailable payload even if provider throws unexpectedly", async () => {
      jest
        .mocked(mapplsProvider.reverseGeocodeWithMappls)
        .mockRejectedValueOnce(new Error("Unexpected internal failure"));

      const response = await POST(
        makeJsonRequest({ latitude: 28.6139, longitude: 77.209 })
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toEqual({
        ok: true,
        data: {
          resolutionStatus: "unavailable",
          source: "gps",
          coordinates: { latitude: 28.6139, longitude: 77.209 },
          metadata: null,
          reason: expect.any(String),
        },
      });
      expect(JSON.stringify(body)).not.toContain("Unexpected internal failure");
    });
  });

  describe("Group F — B2 integration (Scenarios 28–30)", () => {
    const validatedGpsLocation: GpsUserLocation = {
      source: "GPS",
      granularity: "PRECISE",
      latitude: 28.613945,
      longitude: 77.209012,
      accuracyMeters: 18,
    };

    it("28. preserves exact original B2 GPS coordinates even when provider resolves metadata", async () => {
      jest
        .mocked(mapplsProvider.reverseGeocodeWithMappls)
        .mockImplementationOnce(async () =>
          mapplsProvider.parseMapplsReverseGeocodePayload({
            responseCode: 200,
            results: [
              {
                city: "New Delhi",
                state: "Delhi",
                district: "Central Delhi",
                // Provider centroid differs slightly from raw GPS coords:
                lat: 28.65,
                lng: 77.23,
              },
            ],
          })
        );

      const mockFetch = jest.fn(async (_url, init) =>
        POST(
          new Request("http://localhost:3000/api/location/reverse-geocode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: init?.body,
          })
        )
      ) as unknown as typeof fetch;

      const enriched = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: mockFetch,
      });

      expect(enriched.resolutionStatus).toBe("resolved");
      expect(enriched.metadata).toEqual({
        city: "New Delhi",
        state: "Delhi",
        district: "Central Delhi",
      });
      expect(enriched.location).toEqual({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.613945,
        longitude: 77.209012,
        accuracyMeters: 18,
        city: "New Delhi",
        state: "Delhi",
      });
    });

    it("29. preserves valid GPS location and accuracyMeters when provider failure or network timeout occurs", async () => {
      const failingFetch = jest
        .fn()
        .mockRejectedValue(new Error("Network offline")) as unknown as typeof fetch;

      const enriched = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: failingFetch,
      });

      expect(enriched).toEqual({
        location: validatedGpsLocation,
        resolutionStatus: "unavailable",
        metadata: null,
        reason: expect.any(String),
      });
      expect(enriched.location.accuracyMeters).toBe(18);
      expect(enriched.location.latitude).toBe(28.613945);
      expect(enriched.location.longitude).toBe(77.209012);
    });

    it("30. keeps source strictly as GPS/PRECISE and never switches to MANUAL or city centroid", async () => {
      const mockFetch = jest.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              resolutionStatus: "partial",
              source: "gps",
              coordinates: {
                latitude: validatedGpsLocation.latitude,
                longitude: validatedGpsLocation.longitude,
              },
              metadata: {
                city: "Noida",
                state: "Uttar Pradesh",
              },
            },
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;

      const enriched = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: mockFetch,
      });

      expect(enriched.resolutionStatus).toBe("partial");
      expect(enriched.metadata).toEqual({
        city: "Noida",
        state: "Uttar Pradesh",
      });
      expect(enriched.location.source).toBe("GPS");
      expect(enriched.location.granularity).toBe("PRECISE");
      expect(enriched.location.accuracyMeters).toBe(18);
      expect(enriched.location.latitude).toBe(28.613945);
      expect(enriched.location.longitude).toBe(77.209012);
    });

    it("handles HTTP failure, malformed JSON, unexpected envelope, unavailable metadata, and rejects non-GPS input", async () => {
      await expect(
        enrichGpsLocationWithMetadata({
          source: "MANUAL",
          granularity: "CITY",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: null,
          city: "Delhi",
        } as unknown as GpsUserLocation)
      ).rejects.toThrow();

      const httpErrorFetch = jest.fn().mockResolvedValue(
        new Response("Server error", { status: 500 })
      ) as unknown as typeof fetch;
      const httpErrRes = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: httpErrorFetch,
        timeoutMs: 1000,
      });
      expect(httpErrRes.resolutionStatus).toBe("unavailable");
      expect(httpErrRes.location).toEqual(validatedGpsLocation);

      const badJsonFetch = jest.fn().mockResolvedValue(
        new Response("{invalid", { status: 200 })
      ) as unknown as typeof fetch;
      const badJsonRes = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: badJsonFetch,
      });
      expect(badJsonRes.resolutionStatus).toBe("invalid_response");
      expect(badJsonRes.location).toEqual(validatedGpsLocation);

      const badShapeFetch = jest.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, error: { code: "ERR" } }), {
          status: 200,
        })
      ) as unknown as typeof fetch;
      const badShapeRes = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: badShapeFetch,
      });
      expect(badShapeRes.resolutionStatus).toBe("invalid_response");
      expect(badShapeRes.location).toEqual(validatedGpsLocation);

      const nullMetaFetch = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              resolutionStatus: "unavailable",
              source: "gps",
              coordinates: {
                latitude: validatedGpsLocation.latitude,
                longitude: validatedGpsLocation.longitude,
              },
              metadata: null,
              reason: "No administrative metadata.",
            },
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;
      const nullMetaRes = await enrichGpsLocationWithMetadata(validatedGpsLocation, {
        fetchImpl: nullMetaFetch,
      });
      expect(nullMetaRes).toEqual({
        location: validatedGpsLocation,
        resolutionStatus: "unavailable",
        metadata: null,
        reason: "No administrative metadata.",
      });
    });
  });
});
