/**
 * @jest-environment node
 */
import fs from "node:fs";
import path from "node:path";
import * as geonamesProvider from "@/backend/providers/geonames.provider";
import {
  clearManualGeocodeCache,
  geocodeManualCity,
} from "@/backend/services/manual-geocode.service";
import { POST } from "@/app/api/location/manual-geocode/route";
import { AppError, ValidationError } from "@/shared/utils/errors";
import {
  validateCoordinatesInput,
  validateManualGeocodeRequest,
} from "@/shared/validators/location.validator";

jest.mock("@/backend/providers/geonames.provider", () => {
  const actual = jest.requireActual("@/backend/providers/geonames.provider");
  return {
    __esModule: true,
    ...actual,
    geocodeCityWithGeoNames: jest.fn(
      (...args: Parameters<typeof actual.geocodeCityWithGeoNames>) =>
        actual.geocodeCityWithGeoNames(...args)
    ),
  };
});

describe("P1-B B5: GeoNames Manual City Geocoding Backend & Route", () => {
  const TEST_USERNAME = "test-geonames-user-secret";
  const originalUsername = process.env.GEONAMES_USERNAME;

  beforeEach(() => {
    process.env.GEONAMES_USERNAME = TEST_USERNAME;
    clearManualGeocodeCache();
  });

  afterEach(() => {
    if (originalUsername === undefined) {
      delete process.env.GEONAMES_USERNAME;
    } else {
      process.env.GEONAMES_USERNAME = originalUsername;
    }
    clearManualGeocodeCache();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  describe("Request validation & GeoNames query parameters", () => {
    it("validates cityName, optional 6-char eLoc, optional state/district and rejects invalid inputs", () => {
      expect(
        validateManualGeocodeRequest({
          cityName: "  New Delhi  ",
          eLoc: " 38FD1E ",
          state: " Delhi ",
          district: " New Delhi ",
        })
      ).toEqual({
        cityName: "New Delhi",
        eLoc: "38FD1E",
        state: "Delhi",
        district: "New Delhi",
      });

      expect(() => validateManualGeocodeRequest(null)).toThrow(ValidationError);
      expect(() => validateManualGeocodeRequest({ cityName: "   " })).toThrow(
        ValidationError
      );
      expect(() =>
        validateManualGeocodeRequest({ cityName: "Delhi", eLoc: "bad!" })
      ).toThrow(ValidationError);
      expect(() =>
        validateManualGeocodeRequest({ cityName: "Delhi", state: 123 })
      ).toThrow(ValidationError);
      expect(() =>
        validateManualGeocodeRequest({ cityName: "Delhi", district: "   " })
      ).toThrow(ValidationError);
      expect(() =>
        validateManualGeocodeRequest({ cityName: "Delhi", eLoc: 123456 })
      ).toThrow(ValidationError);
    });

    it("calls GeoNames searchJSON HTTPS endpoint with required query params and never leaks username", async () => {
      const mockFetch = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            totalResultsCount: 2,
            geonames: [
              {
                name: "New Delhi",
                adminName1: "Delhi",
                countryCode: "IN",
                fcl: "P",
                lat: "28.62137",
                lng: "77.2148",
              },
              {
                name: "Delhi",
                adminName1: "Delhi",
                countryCode: "IN",
                fcl: "P",
                lat: "28.65195",
                lng: "77.23149",
              },
            ],
          }),
          { status: 200 }
        )
      );

      const match = await geonamesProvider.geocodeCityWithGeoNames(
        { cityName: "Delhi", state: "Delhi" },
        { fetchImpl: mockFetch }
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.origin + url.pathname).toBe(
        "https://secure.geonames.org/searchJSON"
      );
      expect(url.searchParams.get("q")).toBe("Delhi");
      expect(url.searchParams.get("country")).toBe("IN");
      expect(url.searchParams.get("featureClass")).toBe("P");
      expect(url.searchParams.get("maxRows")).toBe("5");
      expect(url.searchParams.get("username")).toBe(TEST_USERNAME);

      expect(match).toEqual({
        coordinates: { latitude: 28.65195, longitude: 77.23149 },
        matchedCity: "Delhi",
        matchedState: "Delhi",
        countryCode: "IN",
      });
    });

    it("throws clear configuration error referencing GEONAMES_USERNAME without I/O when username missing", async () => {
      delete process.env.GEONAMES_USERNAME;
      const mockFetch = jest.fn();

      await expect(
        geonamesProvider.geocodeCityWithGeoNames(
          { cityName: "Pune", state: "Maharashtra" },
          { fetchImpl: mockFetch }
        )
      ).rejects.toThrow(/GEONAMES_USERNAME/);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe("GeoNames response matching & coordinate validation", () => {
    it("resolves valid city and matching state accurately (supporting numeric strings & numbers)", () => {
      const parsed = geonamesProvider.parseGeoNamesSearchPayload(
        {
          geonames: [
            {
              name: "Pune",
              adminName1: "  Maharashtra ",
              countryCode: "IN",
              fcl: "P",
              lat: "18.5204",
              lng: 73.8567,
            },
          ],
        },
        { cityName: "pune", state: "maharashtra" }
      );

      expect(parsed).toEqual({
        coordinates: { latitude: 18.5204, longitude: 73.8567 },
        matchedCity: "Pune",
        matchedState: "Maharashtra",
        countryCode: "IN",
      });
    });

    it("rejects wrong state without silently returning another state's coordinates", () => {
      expect(() =>
        geonamesProvider.parseGeoNamesSearchPayload(
          {
            geonames: [
              {
                name: "Aurangabad",
                adminName1: "Maharashtra",
                countryCode: "IN",
                fcl: "P",
                lat: "19.8762",
                lng: "75.3433",
              },
            ],
          },
          { cityName: "Aurangabad", state: "Bihar" }
        )
      ).toThrow(AppError);
    });

    it("rejects wrong country even if city name and state match", () => {
      expect(() =>
        geonamesProvider.parseGeoNamesSearchPayload(
          {
            geonames: [
              {
                name: "Delhi",
                adminName1: "Ontario",
                countryCode: "CA",
                fcl: "P",
                lat: "42.85",
                lng: "-80.5",
              },
            ],
          },
          { cityName: "Delhi", state: "Ontario" }
        )
      ).toThrow(AppError);
    });

    it("rejects multiple ambiguous matches rather than selecting the first entry", () => {
      expect(() =>
        geonamesProvider.parseGeoNamesSearchPayload(
          {
            geonames: [
              {
                name: "Aurangabad",
                adminName1: "Maharashtra",
                countryCode: "IN",
                fcl: "P",
                lat: "19.8762",
                lng: "75.3433",
              },
              {
                name: "Aurangabad",
                adminName1: "Bihar",
                countryCode: "IN",
                fcl: "P",
                lat: "24.752",
                lng: "84.3742",
              },
            ],
          },
          { cityName: "Aurangabad" }
        )
      ).toThrow(/ambiguous/i);

      expect(() =>
        geonamesProvider.parseGeoNamesSearchPayload(
          {
            geonames: [
              {
                name: "Rampur",
                adminName1: "Uttar Pradesh",
                countryCode: "IN",
                fcl: "P",
                lat: "28.8",
                lng: "79.02",
              },
              {
                name: "Rampur",
                adminName1: "Uttar Pradesh",
                countryCode: "IN",
                fcl: "P",
                lat: "25.5",
                lng: "82.6",
              },
            ],
          },
          { cityName: "Rampur", state: "Uttar Pradesh" }
        )
      ).toThrow(/ambiguous/i);
    });

    it("rejects empty results and malformed GeoNames payloads", () => {
      expect(() =>
        geonamesProvider.parseGeoNamesSearchPayload(
          { geonames: [] },
          { cityName: "NonExistentCityXYZ" }
        )
      ).toThrow(AppError);

      for (const bad of [null, {}, { geonames: "invalid" }, { geonames: [null, { countryCode: 123 }] }]) {
        expect(() =>
          geonamesProvider.parseGeoNamesSearchPayload(bad, { cityName: "Delhi" })
        ).toThrow(AppError);
      }
    });

    it("rejects missing, restricted, non-finite, out-of-range, and non-numeric coordinates", () => {
      const badPayloads = [
        { lat: undefined, lng: "77.2" },
        { lat: "28.6", lng: "" },
        { lat: null, lng: "77.2" },
        { lat: "RESTRICTED", lng: "77.2" },
        { lat: Number.NaN, lng: 77.2 },
        { lat: Infinity, lng: 77.2 },
        { lat: "95.1", lng: "77.2" },
        { lat: "28.6", lng: "-181.2" },
      ];

      for (const badCoord of badPayloads) {
        expect(() =>
          geonamesProvider.parseGeoNamesSearchPayload(
            {
              geonames: [
                {
                  name: "Mumbai",
                  adminName1: "Maharashtra",
                  countryCode: "IN",
                  fcl: "P",
                  ...badCoord,
                },
              ],
            },
            { cityName: "Mumbai", state: "Maharashtra" }
          )
        ).toThrow(AppError);
      }

      // App domain coordinate validator rejects raw string coordinates at boundary
      expect(() =>
        validateCoordinatesInput({ latitude: "28.6139", longitude: 77.209 })
      ).toThrow(ValidationError);
    });
  });

  describe("Provider errors, rate limit, timeout, network, invalid JSON & caching", () => {
    it("handles GeoNames API error blocks (rate limits & invalid/unactivated account) safely", async () => {
      const rateLimitFetch = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: {
              message: `hourly limit of credits exceeded for ${TEST_USERNAME}`,
              value: 19,
            },
          }),
          { status: 200 }
        )
      );

      await expect(
        geonamesProvider.geocodeCityWithGeoNames(
          { cityName: "Delhi", state: "Delhi" },
          { fetchImpl: rateLimitFetch }
        )
      ).rejects.toMatchObject({ code: "GEONAMES_RATE_LIMIT", statusCode: 503 });

      const authErrFetch = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: {
              message: `user ${TEST_USERNAME} does not exist`,
              value: 10,
            },
          }),
          { status: 200 }
        )
      );
      await expect(
        geonamesProvider.geocodeCityWithGeoNames(
          { cityName: "Delhi", state: "Delhi" },
          { fetchImpl: authErrFetch }
        )
      ).rejects.toMatchObject({ code: "GEONAMES_AUTH_ERROR", statusCode: 502 });

      const genericStatusFetch = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ status: { message: "invalid param", value: 14 } }),
          { status: 200 }
        )
      );
      await expect(
        geonamesProvider.geocodeCityWithGeoNames(
          { cityName: "Delhi" },
          { fetchImpl: genericStatusFetch, username: "custom-user" }
        )
      ).rejects.toMatchObject({ code: "GEONAMES_UPSTREAM_ERROR", statusCode: 502 });
    });

    it("handles HTTP errors, invalid JSON, timeout, and network failure cleanly without leaking username", async () => {
      const badJsonFetch = jest
        .fn()
        .mockResolvedValue(new Response("{not-json", { status: 200 }));
      await expect(
        geonamesProvider.geocodeCityWithGeoNames(
          { cityName: "Delhi" },
          { fetchImpl: badJsonFetch }
        )
      ).rejects.toMatchObject({ code: "GEONAMES_INVALID_JSON" });

      for (const status of [401, 403, 429, 500, 503]) {
        const errFetch = jest
          .fn()
          .mockResolvedValue(
            new Response(`secret leak ${TEST_USERNAME}`, { status })
          );
        try {
          await geonamesProvider.geocodeCityWithGeoNames(
            { cityName: "Delhi" },
            { fetchImpl: errFetch }
          );
          throw new Error("Expected failure");
        } catch (err) {
          expect(err).toBeInstanceOf(AppError);
          expect(String((err as Error).message)).not.toContain(TEST_USERNAME);
        }
      }

      const netFetch = jest
        .fn()
        .mockRejectedValue(
          new Error(`Failed https://secure.geonames.org/?username=${TEST_USERNAME}`)
        );
      try {
        await geonamesProvider.geocodeCityWithGeoNames(
          { cityName: "Delhi" },
          { fetchImpl: netFetch }
        );
        throw new Error("Expected network error");
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe("GEONAMES_UPSTREAM_ERROR");
        expect((err as AppError).message).not.toContain(TEST_USERNAME);
      }

      jest.useFakeTimers();
      const slowFetch = jest.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const e = new Error("Aborted");
              e.name = "AbortError";
              reject(e);
            });
          })
      );
      const pending = geonamesProvider.geocodeCityWithGeoNames(
        { cityName: "Delhi" },
        { fetchImpl: slowFetch, timeoutMs: 100 }
      );
      jest.advanceTimersByTime(100);
      await expect(pending).rejects.toMatchObject({
        code: "GEONAMES_TIMEOUT",
        statusCode: 504,
      });
      jest.useRealTimers();
    });

    it("caches successful GeoNames city resolutions in memory without repeating upstream lookups", async () => {
      const spyProvider = {
        geocodeCityWithGeoNames: jest.fn().mockResolvedValue({
          coordinates: { latitude: 18.5204, longitude: 73.8567 },
          matchedCity: "Pune",
          matchedState: "Maharashtra",
          countryCode: "IN" as const,
        }),
      };

      const first = await geocodeManualCity(
        { cityName: "Pune", state: "Maharashtra", eLoc: "PUN001" },
        { provider: spyProvider }
      );
      const second = await geocodeManualCity(
        { cityName: " pune ", state: " maharashtra ", eLoc: "PUN001" },
        { provider: spyProvider }
      );

      expect(first).toEqual(second);
      expect(spyProvider.geocodeCityWithGeoNames).toHaveBeenCalledTimes(1);

      const bypassed = await geocodeManualCity(
        { cityName: "Pune" },
        { provider: spyProvider, bypassCache: true }
      );
      expect(bypassed.coordinates).toEqual({ latitude: 18.5204, longitude: 73.8567 });
      expect(spyProvider.geocodeCityWithGeoNames).toHaveBeenCalledTimes(2);

      // Exercise bounded cache eviction safely above MAX_CACHE_ENTRIES (100)
      for (let i = 0; i < 102; i += 1) {
        await geocodeManualCity(
          { cityName: `City-${i}` },
          { provider: spyProvider }
        );
      }
      expect(spyProvider.geocodeCityWithGeoNames).toHaveBeenCalledTimes(104);
    });
  });

  describe("API route POST /api/location/manual-geocode & Security", () => {
    it("returns 200 with canonical B1 ManualUserLocation, city_reference_point granularity, null accuracy, and GeoNames attribution", async () => {
      jest
        .mocked(geonamesProvider.geocodeCityWithGeoNames)
        .mockResolvedValueOnce({
          coordinates: { latitude: 28.62137, longitude: 77.2148 },
          matchedCity: "New Delhi",
          matchedState: "Delhi",
          countryCode: "IN",
        });

      const res = await POST(
        new Request("http://localhost:3000/api/location/manual-geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eLoc: "38FD1E",
            cityName: "New Delhi",
            state: "Delhi",
            district: "New Delhi",
          }),
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(body).toEqual({
        ok: true,
        data: {
          source: "manual",
          granularity: "city_reference_point",
          accuracy: null,
          eLoc: "38FD1E",
          city: "New Delhi",
          state: "Delhi",
          district: "New Delhi",
          country: "India",
          coordinates: {
            latitude: 28.62137,
            longitude: 77.2148,
          },
          location: {
            source: "MANUAL",
            granularity: "CITY",
            latitude: 28.62137,
            longitude: 77.2148,
            accuracyMeters: null,
            city: "New Delhi",
            state: "Delhi",
            country: "India",
          },
          attribution: "GeoNames",
        },
      });
      expect(JSON.stringify(body)).not.toContain(TEST_USERNAME);
    });

    it("returns 400 on invalid JSON or validation error without invoking provider, and maps provider errors cleanly", async () => {
      const badJsonRes = await POST(
        new Request("http://localhost:3000/api/location/manual-geocode", {
          method: "POST",
          body: "{bad",
        })
      );
      expect(badJsonRes.status).toBe(400);

      const badBodyRes = await POST(
        new Request("http://localhost:3000/api/location/manual-geocode", {
          method: "POST",
          body: JSON.stringify({ cityName: "", eLoc: "bad!" }),
        })
      );
      expect(badBodyRes.status).toBe(400);
      expect(geonamesProvider.geocodeCityWithGeoNames).not.toHaveBeenCalled();

      jest
        .mocked(geonamesProvider.geocodeCityWithGeoNames)
        .mockRejectedValueOnce(
          new AppError("GEONAMES_AMBIGUOUS", "Multiple matching cities found.", 422)
        );
      const errRes = await POST(
        new Request("http://localhost:3000/api/location/manual-geocode", {
          method: "POST",
          body: JSON.stringify({ cityName: "Aurangabad" }),
        })
      );
      expect(errRes.status).toBe(422);
      const errBody = await errRes.json();
      expect(errBody).toEqual({
        ok: false,
        error: {
          code: "GEONAMES_AMBIGUOUS",
          message: "Multiple matching cities found.",
        },
      });
    });

    it("never exposes GEONAMES_USERNAME in frontend modules and enforces server-only provider guard", async () => {
      const clientDir = path.resolve(process.cwd(), "src/frontend");
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
        }
      };
      walk(clientDir);

      for (const file of files) {
        const content = fs.readFileSync(file, "utf8");
        expect(content).not.toContain("GEONAMES_USERNAME");
        expect(content).not.toMatch(/from\s+["']@\/backend\//);
      }

      const globalWithWindow = globalThis as { window?: unknown };
      const hadWindow = "window" in globalWithWindow;
      const prevWindow = globalWithWindow.window;
      globalWithWindow.window = {};
      try {
        await expect(
          geonamesProvider.geocodeCityWithGeoNames({ cityName: "Delhi" })
        ).rejects.toThrow(/server/i);
      } finally {
        if (hadWindow) globalWithWindow.window = prevWindow;
        else delete globalWithWindow.window;
      }
    });
  });
});
