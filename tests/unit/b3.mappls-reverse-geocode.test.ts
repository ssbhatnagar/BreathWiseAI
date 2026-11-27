/**
 * @jest-environment node
 */
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_MAPPLS_TIMEOUT_MS,
  parseMapplsReverseGeocodePayload,
  reverseGeocodeWithMappls,
} from "@/backend/providers/mappls.provider";
import { resolveGpsLocationMetadata } from "@/backend/services/location-metadata.service";
import { validateCoordinatesInput } from "@/shared/validators/location.validator";
import { ValidationError } from "@/shared/utils/errors";

describe("P1-B B3: Mappls Reverse Geocoding (Scenarios 1–27)", () => {
  const TEST_SECRET_KEY = "test-only-mappls-rest-secret-999";
  const originalKey = process.env.MAPPLS_REST_KEY;

  beforeEach(() => {
    process.env.MAPPLS_REST_KEY = TEST_SECRET_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.MAPPLS_REST_KEY;
    } else {
      process.env.MAPPLS_REST_KEY = originalKey;
    }
    jest.restoreAllMocks();
  });

  describe("Group A — Input validation (Scenarios 1–5)", () => {
    it("1. accepts valid GPS coordinates", () => {
      expect(
        validateCoordinatesInput({ latitude: 28.6139, longitude: 77.209 })
      ).toEqual({ latitude: 28.6139, longitude: 77.209 });
      expect(
        validateCoordinatesInput({ latitude: -90, longitude: 180 })
      ).toEqual({ latitude: -90, longitude: 180 });
      expect(
        validateCoordinatesInput({ latitude: 90, longitude: -180 })
      ).toEqual({ latitude: 90, longitude: -180 });
    });

    it("2. rejects missing latitude or longitude", () => {
      expect(() => validateCoordinatesInput({ latitude: 28.6139 })).toThrow(
        ValidationError
      );
      expect(() => validateCoordinatesInput({ longitude: 77.209 })).toThrow(
        ValidationError
      );
      expect(() => validateCoordinatesInput({})).toThrow(ValidationError);
      expect(() => validateCoordinatesInput(null)).toThrow(ValidationError);
    });

    it("3. rejects non-finite coordinate values", () => {
      for (const bad of [Number.NaN, Infinity, -Infinity, "28.6139", null]) {
        expect(() =>
          validateCoordinatesInput({ latitude: bad, longitude: 77.209 })
        ).toThrow(ValidationError);
        expect(() =>
          validateCoordinatesInput({ latitude: 28.6139, longitude: bad })
        ).toThrow(ValidationError);
      }
    });

    it("4. rejects out-of-range latitude", () => {
      expect(() =>
        validateCoordinatesInput({ latitude: -90.0001, longitude: 77.209 })
      ).toThrow(ValidationError);
      expect(() =>
        validateCoordinatesInput({ latitude: 90.0001, longitude: 77.209 })
      ).toThrow(ValidationError);
    });

    it("5. rejects out-of-range longitude", () => {
      expect(() =>
        validateCoordinatesInput({ latitude: 28.6139, longitude: -180.0001 })
      ).toThrow(ValidationError);
      expect(() =>
        validateCoordinatesInput({ latitude: 28.6139, longitude: 180.0001 })
      ).toThrow(ValidationError);
    });
  });

  describe("Group B — Provider response parsing (Scenarios 6–13)", () => {
    it("6. parses full city, state, and district response into resolved status with trimming", () => {
      const outcome = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: "  New Delhi  ",
            state: " Delhi ",
            district: " New Delhi ",
            lat: 28.6139,
            lng: 77.209,
          },
        ],
      });

      expect(outcome).toEqual({
        status: "resolved",
        metadata: {
          city: "New Delhi",
          state: "Delhi",
          district: "New Delhi",
        },
      });
    });

    it("7. handles missing city without substituting village, locality, or formattedAddress", () => {
      const outcome = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: "",
            village: "Rampur Village",
            locality: "Okhla Phase II",
            formattedAddress: "Okhla Phase II, New Delhi, Delhi",
            state: "Delhi",
            district: "South East District",
          },
        ],
      });

      expect(outcome).toEqual({
        status: "partial",
        metadata: {
          state: "Delhi",
          district: "South East District",
        },
      });
      expect(outcome.metadata?.city).toBeUndefined();
    });

    it("8. handles missing state into partial status", () => {
      const outcome = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: "Mumbai",
            state: "   ",
            district: "Mumbai Suburban",
          },
        ],
      });

      expect(outcome).toEqual({
        status: "partial",
        metadata: {
          city: "Mumbai",
          district: "Mumbai Suburban",
        },
      });
    });

    it("9. handles missing district without substituting subDistrict", () => {
      const outcome = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: "Bengaluru",
            state: "Karnataka",
            district: "",
            subDistrict: "Bengaluru North",
          },
        ],
      });

      expect(outcome).toEqual({
        status: "partial",
        metadata: {
          city: "Bengaluru",
          state: "Karnataka",
        },
      });
      expect(outcome.metadata?.district).toBeUndefined();
    });

    it("10. handles empty results array and payload responseCode 204 as unavailable metadata", () => {
      expect(
        parseMapplsReverseGeocodePayload({
          responseCode: 200,
          results: [],
        })
      ).toEqual({
        status: "unavailable",
        metadata: null,
        reason: "No reverse geocoding results found.",
      });

      expect(
        parseMapplsReverseGeocodePayload({
          responseCode: 204,
          results: [],
        })
      ).toEqual({
        status: "unavailable",
        metadata: null,
        reason: "No reverse geocoding results found.",
      });
    });

    it("11. handles multiple results using documented primary result ordering without blending secondary records", () => {
      const outcome = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: "Gurugram",
            state: "Haryana",
            district: "",
          },
          {
            city: "New Delhi",
            state: "Delhi",
            district: "South West Delhi",
          },
        ],
      });

      expect(outcome).toEqual({
        status: "partial",
        metadata: {
          city: "Gurugram",
          state: "Haryana",
        },
      });
    });

    it("12. rejects incorrect administrative field types and flags completely corrupt field schemas as invalid_response", () => {
      const mixedTypes = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: 12345,
            state: "Delhi",
            district: "Central Delhi",
          },
        ],
      });
      expect(mixedTypes).toEqual({
        status: "partial",
        metadata: {
          state: "Delhi",
          district: "Central Delhi",
        },
      });

      const allInvalidTypes = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            city: 123,
            state: { name: "Delhi" },
            district: ["New Delhi"],
          },
        ],
      });
      expect(allInvalidTypes.status).toBe("invalid_response");
      expect(allInvalidTypes.metadata).toBeNull();
    });

    it("13. treats unexpected response structure or malformed entries as invalid_response", () => {
      for (const badPayload of [
        null,
        "unexpected string",
        [],
        {},
        { responseCode: 200, results: "not-an-array" },
        { responseCode: 200, results: [null] },
        { responseCode: 500, results: [{ city: "Delhi" }] },
      ]) {
        const outcome = parseMapplsReverseGeocodePayload(badPayload);
        expect(outcome.status).toBe("invalid_response");
        expect(outcome.metadata).toBeNull();
      }
    });
  });

  describe("Group C — Partial metadata (Scenarios 14–17)", () => {
    it("14. city and state without district returns partial metadata", () => {
      expect(
        parseMapplsReverseGeocodePayload({
          responseCode: 200,
          results: [{ city: "Pune", state: "Maharashtra" }],
        })
      ).toEqual({
        status: "partial",
        metadata: { city: "Pune", state: "Maharashtra" },
      });
    });

    it("15. state and district without city returns partial metadata", () => {
      expect(
        parseMapplsReverseGeocodePayload({
          responseCode: 200,
          results: [{ state: "Rajasthan", district: "Barmer" }],
        })
      ).toEqual({
        status: "partial",
        metadata: { state: "Rajasthan", district: "Barmer" },
      });
    });

    it("16. district-only metadata returns partial metadata", () => {
      expect(
        parseMapplsReverseGeocodePayload({
          responseCode: 200,
          results: [{ district: "Leh" }],
        })
      ).toEqual({
        status: "partial",
        metadata: { district: "Leh" },
      });
    });

    it("17. rural/village response without city never invents city and returns unavailable if no admin fields exist", () => {
      const ruralWithDistrict = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            village: "Chandanpur",
            subDistrict: "Tehsil Sadar",
            district: "Mathura",
            state: "Uttar Pradesh",
          },
        ],
      });
      expect(ruralWithDistrict).toEqual({
        status: "partial",
        metadata: {
          state: "Uttar Pradesh",
          district: "Mathura",
        },
      });
      expect(ruralWithDistrict.metadata?.city).toBeUndefined();

      const villageOnly = parseMapplsReverseGeocodePayload({
        responseCode: 200,
        results: [
          {
            village: "Chandanpur",
            locality: "East Sector",
            formattedAddress: "Chandanpur Village",
          },
        ],
      });
      expect(villageOnly).toEqual({
        status: "unavailable",
        metadata: null,
        reason: "No administrative metadata fields present in Mappls response.",
      });
    });
  });

  describe("Group D — Provider failures & Mappls transport rules (Scenarios 18–23)", () => {
    it("sends static access_token, lat, lng without lang=hi to documented Mappls endpoint", async () => {
      const mockFetch = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            responseCode: 200,
            results: [{ city: "New Delhi", state: "Delhi", district: "New Delhi" }],
          }),
          { status: 200 }
        )
      );

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch }
      );

      expect(outcome.status).toBe("resolved");
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const calledUrl = new URL(mockFetch.mock.calls[0][0] as string);
      expect(calledUrl.origin + calledUrl.pathname).toBe(
        "https://search.mappls.com/search/address/rev-geocode"
      );
      expect(calledUrl.searchParams.get("lat")).toBe("28.6139");
      expect(calledUrl.searchParams.get("lng")).toBe("77.209");
      expect(calledUrl.searchParams.get("access_token")).toBe(TEST_SECRET_KEY);
      expect(calledUrl.searchParams.has("lang")).toBe(false);
    });

    it("returns safe unavailable outcome naming missing MAPPLS_REST_KEY without secret exposure", async () => {
      delete process.env.MAPPLS_REST_KEY;
      const mockFetch = jest.fn();

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch }
      );
      const explicitNull = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch, apiKey: null }
      );
      const blankKey = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch, apiKey: "   " }
      );

      expect(mockFetch).not.toHaveBeenCalled();
      for (const res of [outcome, explicitNull, blankKey]) {
        expect(res.status).toBe("unavailable");
        expect(res.metadata).toBeNull();
        expect(res.reason).toContain("MAPPLS_REST_KEY");
      }
    });

    it("18. handles request timeout safely without retrying or throwing", async () => {
      jest.useFakeTimers();
      const mockFetch = jest.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          })
      );

      const promise = reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch, timeoutMs: 250 }
      );

      jest.advanceTimersByTime(250);
      const outcome = await promise;
      jest.useRealTimers();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(outcome.status).toBe("unavailable");
      expect(outcome.metadata).toBeNull();
      expect(outcome.reason).toMatch(/timed out/i);
      expect(DEFAULT_MAPPLS_TIMEOUT_MS).toBeGreaterThan(0);
    });

    it("19. handles network failure safely without throwing", async () => {
      const mockFetch = jest
        .fn()
        .mockRejectedValue(new Error("ECONNREFUSED upstream"));

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch }
      );

      expect(outcome.status).toBe("unavailable");
      expect(outcome.metadata).toBeNull();
    });

    it("20. handles HTTP 401 safely without exposing upstream body or key", async () => {
      const mockFetch = jest.fn().mockResolvedValue(
        new Response(`invalid access_token=${TEST_SECRET_KEY}`, { status: 401 })
      );

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch }
      );

      expect(outcome.status).toBe("unavailable");
      expect(outcome.metadata).toBeNull();
      expect(JSON.stringify(outcome)).not.toContain(TEST_SECRET_KEY);
    });

    it("21. handles HTTP 403 safely without exposing upstream body or key", async () => {
      const mockFetch = jest
        .fn()
        .mockResolvedValue(new Response("Forbidden upstream IP", { status: 403 }));

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch }
      );

      expect(outcome.status).toBe("unavailable");
      expect(outcome.metadata).toBeNull();
      expect(JSON.stringify(outcome)).not.toContain("Forbidden upstream IP");
    });

    it("22. handles HTTP 5xx, 400, 412, 404, 429, and 204 safely", async () => {
      for (const status of [204, 400, 404, 412, 429, 500, 503]) {
        const mockFetch = jest.fn().mockResolvedValue(
          status === 204
            ? new Response(null, { status: 204 })
            : new Response("Upstream error payload", { status })
        );

        const outcome = await reverseGeocodeWithMappls(
          { latitude: 28.6139, longitude: 77.209 },
          { fetchImpl: mockFetch }
        );

        expect(outcome.status).toBe("unavailable");
        expect(outcome.metadata).toBeNull();
        expect(JSON.stringify(outcome)).not.toContain("Upstream error payload");
      }
    });

    it("23. handles malformed JSON / invalid provider payload as invalid_response", async () => {
      const mockFetch = jest
        .fn()
        .mockResolvedValue(new Response("{not-valid-json", { status: 200 }));

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: mockFetch }
      );

      expect(outcome.status).toBe("invalid_response");
      expect(outcome.metadata).toBeNull();
    });
  });

  describe("Group E — Security (Scenarios 24–27)", () => {
    it("24. API key never appears in service response or client source files", async () => {
      const result = await resolveGpsLocationMetadata(
        { latitude: 28.6139, longitude: 77.209 },
        {
          provider: {
            reverseGeocodeWithMappls: (coords) =>
              reverseGeocodeWithMappls(coords, {
                apiKey: TEST_SECRET_KEY,
                fetchImpl: jest.fn().mockResolvedValue(
                  new Response(
                    JSON.stringify({
                      responseCode: 200,
                      results: [
                        { city: "New Delhi", state: "Delhi", district: "New Delhi" },
                      ],
                    }),
                    { status: 200 }
                  )
                ),
              }),
          },
        }
      );

      expect(JSON.stringify(result)).not.toContain(TEST_SECRET_KEY);
      const clientDir = path.resolve(process.cwd(), "src/frontend");
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else files.push(full);
        }
      };
      walk(clientDir);
      for (const file of files) {
        const content = fs.readFileSync(file, "utf8");
        expect(content).not.toContain("MAPPLS_REST_KEY");
      }
    });

    it("25. API key never appears in logs or error messages when upstream fails", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});

      const leakingFetch = jest.fn().mockRejectedValue(
        new Error(`request failed for https://search.mappls.com/?access_token=${TEST_SECRET_KEY}`)
      );

      const outcome = await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: leakingFetch }
      );

      expect(JSON.stringify(outcome)).not.toContain(TEST_SECRET_KEY);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    });

    it("26. invalid input never triggers provider I/O", async () => {
      const spyProvider = {
        reverseGeocodeWithMappls: jest.fn(),
      };

      await expect(
        resolveGpsLocationMetadata(
          { latitude: 120, longitude: 77.209 },
          { provider: spyProvider }
        )
      ).rejects.toThrow(ValidationError);

      expect(spyProvider.reverseGeocodeWithMappls).not.toHaveBeenCalled();
    });

    it("27. enforces server-only provider guard and confirms zero backend imports in frontend modules", () => {
      const clientDir = path.resolve(process.cwd(), "src/frontend");
      const tsFiles: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (/\.(ts|tsx)$/.test(entry.name)) tsFiles.push(full);
        }
      };
      walk(clientDir);

      for (const file of tsFiles) {
        const content = fs.readFileSync(file, "utf8");
        expect(content).not.toMatch(/from\s+["']@\/backend\//);
        expect(content).not.toMatch(/from\s+["'](?:\.\.\/)+backend\//);
      }

      const globalWithWindow = globalThis as { window?: unknown };
      const hadWindow = "window" in globalWithWindow;
      const prevWindow = globalWithWindow.window;
      globalWithWindow.window = {};
      return reverseGeocodeWithMappls({ latitude: 28.6139, longitude: 77.209 })
        .then((outcome) => {
          expect(outcome.status).toBe("unavailable");
          expect(outcome.metadata).toBeNull();
          expect(outcome.reason).toMatch(/server/i);
        })
        .finally(() => {
          if (hadWindow) {
            globalWithWindow.window = prevWindow;
          } else {
            delete globalWithWindow.window;
          }
        });
    });
  });
});
