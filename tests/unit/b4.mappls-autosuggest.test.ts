/**
 * @jest-environment node
 */
import fs from "node:fs";
import path from "node:path";
import * as autosuggestProvider from "@/backend/providers/mappls-autosuggest.provider";
import { searchCitiesByQuery } from "@/backend/services/city-search.service";
import { GET } from "@/app/api/location/autosuggest/route";
import {
  MAX_CITY_SEARCH_QUERY_LENGTH,
  MIN_CITY_SEARCH_QUERY_LENGTH,
  validateCitySearchQuery,
} from "@/shared/validators/location.validator";
import { ValidationError } from "@/shared/utils/errors";

jest.mock("@/backend/providers/mappls-autosuggest.provider", () => {
  const actual = jest.requireActual("@/backend/providers/mappls-autosuggest.provider");
  return {
    __esModule: true,
    ...actual,
    autosuggestCitiesWithMappls: jest.fn(
      (...args: Parameters<typeof actual.autosuggestCitiesWithMappls>) =>
        actual.autosuggestCitiesWithMappls(...args)
    ),
  };
});

describe("P1-B B4: Mappls City Autosuggest Backend & Contract", () => {
  const TEST_SECRET_KEY = "test-only-mappls-autosuggest-secret-777";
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
    jest.clearAllMocks();
  });

  describe("Group A — Query validation (Scenarios 1–5)", () => {
    it("1. accepts valid city search queries and trims surrounding whitespace", () => {
      expect(MIN_CITY_SEARCH_QUERY_LENGTH).toBe(2);
      expect(MAX_CITY_SEARCH_QUERY_LENGTH).toBe(45);
      expect(validateCitySearchQuery("  New Delhi  ")).toBe("New Delhi");
      expect(validateCitySearchQuery("Om")).toBe("Om");
    });

    it("2. rejects missing, empty, and whitespace-only queries", () => {
      for (const bad of ["", "   ", "\t\n"]) {
        expect(() => validateCitySearchQuery(bad)).toThrow(ValidationError);
      }
    });

    it("3. rejects queries shorter than 2 characters", () => {
      expect(() => validateCitySearchQuery("D")).toThrow(ValidationError);
      expect(() => validateCitySearchQuery("  a  ")).toThrow(ValidationError);
    });

    it("4. accepts queries of exact length 45 characters", () => {
      const exact45 = "A".repeat(45);
      expect(validateCitySearchQuery(exact45)).toBe(exact45);
    });

    it("5. rejects queries longer than 45 characters and non-string/malformed inputs", () => {
      expect(() => validateCitySearchQuery("A".repeat(46))).toThrow(
        ValidationError
      );
      for (const malformed of [null, undefined, 123, {}, []]) {
        expect(() => validateCitySearchQuery(malformed)).toThrow(ValidationError);
      }
    });
  });

  describe("Group B — Provider request (Scenarios 6–10)", () => {
    function makeMockSuccessFetch() {
      return jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            suggestedLocations: [
              {
                eLoc: "38FD1E",
                placeName: "New Delhi",
                placeAddress: "New Delhi, Delhi",
                type: "City",
                addressTokens: {
                  city: "New Delhi",
                  district: "New Delhi",
                  state: "Delhi",
                },
              },
            ],
          }),
          { status: 200 }
        )
      );
    }

    it("6. calls the documented Mappls Autosuggest REST endpoint", async () => {
      const mockFetch = makeMockSuccessFetch();
      await autosuggestProvider.autosuggestCitiesWithMappls("New Delhi", {
        fetchImpl: mockFetch,
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.origin + url.pathname).toBe(
        "https://search.mappls.com/search/places/autosuggest/json"
      );
      expect(url.searchParams.get("query")).toBe("New Delhi");
      expect(url.searchParams.has("lang")).toBe(false);
    });

    it("7. sends server MAPPLS_REST_KEY in access_token query parameter", async () => {
      const mockFetch = makeMockSuccessFetch();
      await autosuggestProvider.autosuggestCitiesWithMappls("Mumbai", {
        fetchImpl: mockFetch,
      });

      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.searchParams.get("access_token")).toBe(TEST_SECRET_KEY);
    });

    it("8. enforces pod=CITY filter parameter", async () => {
      const mockFetch = makeMockSuccessFetch();
      await autosuggestProvider.autosuggestCitiesWithMappls("Pune", {
        fetchImpl: mockFetch,
      });

      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.searchParams.get("pod")).toBe("CITY");
    });

    it("9. enforces region=IND country restriction parameter", async () => {
      const mockFetch = makeMockSuccessFetch();
      await autosuggestProvider.autosuggestCitiesWithMappls("Jaipur", {
        fetchImpl: mockFetch,
      });

      const url = new URL(mockFetch.mock.calls[0][0] as string);
      expect(url.searchParams.get("region")).toBe("IND");
    });

    it("10. handles request timeout safely without retries or leaks", async () => {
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

      const promise = autosuggestProvider.autosuggestCitiesWithMappls("Delhi", {
        fetchImpl: mockFetch,
        timeoutMs: 250,
      });

      jest.advanceTimersByTime(250);
      const outcome = await promise;
      jest.useRealTimers();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(outcome.status).toBe("unavailable");
      expect(outcome.candidates).toEqual([]);
      expect(outcome.reason).toMatch(/timed out/i);
      expect(autosuggestProvider.DEFAULT_MAPPLS_AUTOSUGGEST_TIMEOUT_MS).toBeGreaterThan(0);
    });

    it("handles missing MAPPLS_REST_KEY, HTTP errors (400/401/403/404/412/429/5xx/204), network failures, and invalid JSON", async () => {
      delete process.env.MAPPLS_REST_KEY;
      const unusedFetch = jest.fn();
      const missingKeyRes = await autosuggestProvider.autosuggestCitiesWithMappls(
        "Delhi",
        { fetchImpl: unusedFetch }
      );
      expect(unusedFetch).not.toHaveBeenCalled();
      expect(missingKeyRes.status).toBe("unavailable");
      expect(missingKeyRes.reason).toContain("MAPPLS_REST_KEY");

      process.env.MAPPLS_REST_KEY = TEST_SECRET_KEY;
      for (const status of [204, 400, 401, 403, 404, 412, 429, 500, 503]) {
        const errFetch = jest.fn().mockResolvedValue(
          status === 204
            ? new Response(null, { status: 204 })
            : new Response(`upstream error ${TEST_SECRET_KEY}`, { status })
        );
        const res = await autosuggestProvider.autosuggestCitiesWithMappls(
          "Delhi",
          { fetchImpl: errFetch }
        );
        expect(res.status).toBe("unavailable");
        expect(res.candidates).toEqual([]);
        expect(JSON.stringify(res)).not.toContain(TEST_SECRET_KEY);
        expect(JSON.stringify(res)).not.toContain("upstream error");
      }

      const netErrFetch = jest
        .fn()
        .mockRejectedValue(new Error(`failed https://x/?access_token=${TEST_SECRET_KEY}`));
      const netRes = await autosuggestProvider.autosuggestCitiesWithMappls(
        "Delhi",
        { fetchImpl: netErrFetch }
      );
      expect(netRes.status).toBe("unavailable");
      expect(JSON.stringify(netRes)).not.toContain(TEST_SECRET_KEY);

      const badJsonFetch = jest
        .fn()
        .mockResolvedValue(new Response("{bad-json", { status: 200 }));
      const badJsonRes = await autosuggestProvider.autosuggestCitiesWithMappls(
        "Delhi",
        { fetchImpl: badJsonFetch }
      );
      expect(badJsonRes.status).toBe("invalid_response");
      expect(badJsonRes.candidates).toEqual([]);
    });
  });

  describe("Group C — Response parsing (Scenarios 11–16)", () => {
    it("11. maps valid city candidates cleanly preserving metadata without guessing coordinates", () => {
      const outcome = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          {
            eLoc: "  38FD1E ",
            placeName: " New Delhi ",
            placeAddress: " New Delhi, Delhi ",
            type: "City",
            addressTokens: {
              city: "New Delhi",
              district: "New Delhi",
              state: "Delhi",
            },
          },
        ],
      });

      expect(outcome).toEqual({
        status: "ok",
        candidates: [
          {
            eLoc: "38FD1E",
            cityName: "New Delhi",
            state: "Delhi",
            district: "New Delhi",
            displayAddress: "New Delhi, Delhi",
            source: "manual",
          },
        ],
      });
    });

    it("12. rejects candidate missing eLoc", () => {
      const outcome = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          {
            placeName: "Mumbai",
            type: "City",
            addressTokens: { city: "Mumbai", state: "Maharashtra" },
          },
        ],
      });

      expect(outcome.status).toBe("empty");
      expect(outcome.candidates).toEqual([]);
    });

    it("13. rejects candidate with invalid eLoc format", () => {
      const outcome = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          { eLoc: "bad!", placeName: "Mumbai", type: "City" },
          { eLoc: "12", placeName: "Pune", type: "City" },
          { eLoc: 123456, placeName: "Jaipur", type: "City" },
        ],
      });

      expect(outcome.status).toBe("empty");
      expect(outcome.candidates).toEqual([]);
    });

    it("accepts 6-character alphanumeric eLoc and rejects 7-character, 10-character, and invalid eLoc values", () => {
      const outcome = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          { eLoc: "ABCDEFG", placeName: "TooLongSeven", type: "City" },
          { eLoc: "ABCD123456", placeName: "TooLongTen", type: "City" },
          { eLoc: "AB12", placeName: "TooShortFour", type: "City" },
          { eLoc: "AB12$%", placeName: "MalformedChars", type: "City" },
          { eLoc: 654321, placeName: "NumericNonString", type: "City" },
          { eLoc: "38FD1E", placeName: "New Delhi", type: "City" },
        ],
      });

      expect(outcome).toEqual({
        status: "ok",
        candidates: [
          {
            eLoc: "38FD1E",
            cityName: "New Delhi",
            source: "manual",
          },
        ],
      });
    });

    it("14. rejects candidate missing cityName without substituting district, village, or address", () => {
      const outcome = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          {
            eLoc: "MMI001",
            placeName: "   ",
            placeAddress: "Some District, UP",
            type: "City",
            addressTokens: {
              city: "",
              district: "Lucknow District",
              village: "Some Village",
              locality: "Some Locality",
              state: "Uttar Pradesh",
            },
          },
        ],
      });

      expect(outcome.status).toBe("empty");
      expect(outcome.candidates).toEqual([]);
    });

    it("15. classifies malformed provider responses as invalid_response", () => {
      for (const badPayload of [
        null,
        "string",
        [],
        {},
        { suggestedLocations: "not-an-array" },
        { suggestedLocations: [null] },
      ]) {
        const outcome = autosuggestProvider.parseMapplsAutosuggestPayload(badPayload);
        expect(outcome.status).toBe("invalid_response");
        expect(outcome.candidates).toEqual([]);
      }
    });

    it("16. rejects non-city results (POI, Locality, Village, District, State, or untyped entries)", () => {
      const outcome = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          { eLoc: "POI001", placeName: "India Gate", type: "POI" },
          { eLoc: "LOC001", placeName: "Saket", type: "Locality" },
          { eLoc: "VLG001", placeName: "Rampur", type: "Village" },
          { eLoc: "DST001", placeName: "South Delhi", type: "District" },
          { eLoc: "STT001", placeName: "Delhi", type: "State" },
          { eLoc: "NOTYP1", placeName: "Mystery" },
          {
            eLoc: "BLR001",
            placeName: "Bengaluru",
            type: "CITY",
            addressTokens: { state: "Karnataka" },
          },
        ],
      });

      expect(outcome).toEqual({
        status: "ok",
        candidates: [
          {
            eLoc: "BLR001",
            cityName: "Bengaluru",
            state: "Karnataka",
            source: "manual",
          },
        ],
      });

      const deduped = autosuggestProvider.parseMapplsAutosuggestPayload({
        suggestedLocations: [
          { eLoc: "JAI001", placeName: "Jaipur", type: "City", addressTokens: null },
          { eLoc: "JAI001", placeName: "Jaipur Dup", type: "City" },
        ],
      });
      expect(deduped).toEqual({
        status: "ok",
        candidates: [
          { eLoc: "JAI001", cityName: "Jaipur", source: "manual" },
        ],
      });

      expect(
        autosuggestProvider.parseMapplsAutosuggestPayload({
          suggestedLocations: [],
        })
      ).toEqual({ status: "empty", candidates: [] });
    });
  });

  describe("Group F (Backend/Security) & Route Integration (Scenarios 27–29)", () => {
    it("GET /api/location/autosuggest returns 200 validated city candidates with no-store cache header", async () => {
      jest
        .mocked(autosuggestProvider.autosuggestCitiesWithMappls)
        .mockResolvedValueOnce({
          status: "ok",
          candidates: [
            {
              eLoc: "38FD1E",
              cityName: "New Delhi",
              state: "Delhi",
              district: "New Delhi",
              displayAddress: "New Delhi, Delhi",
              source: "manual",
            },
          ],
        });

      const res = await GET(
        new Request("http://localhost:3000/api/location/autosuggest?query=New+Delhi")
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(body).toEqual({
        ok: true,
        data: {
          query: "New Delhi",
          status: "ok",
          candidates: [
            {
              eLoc: "38FD1E",
              cityName: "New Delhi",
              state: "Delhi",
              district: "New Delhi",
              displayAddress: "New Delhi, Delhi",
              source: "manual",
            },
          ],
        },
      });
    });

    it("searchCitiesByQuery returns safe unavailable fallback when provider throws unexpectedly", async () => {
      const result = await searchCitiesByQuery("Jaipur", {
        provider: {
          autosuggestCitiesWithMappls: () =>
            Promise.reject(new Error("Unexpected network crash")),
        },
      });
      expect(result).toEqual({
        query: "Jaipur",
        status: "unavailable",
        candidates: [],
        reason: "City search service is temporarily unavailable.",
      });
    });
    it("27. API key never leaks in API response, error logs, or frontend code", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      jest
        .mocked(autosuggestProvider.autosuggestCitiesWithMappls)
        .mockRejectedValueOnce(
          new Error(`Failed with access_token=${TEST_SECRET_KEY}`)
        );

      const res = await GET(
        new Request("http://localhost:3000/api/location/autosuggest?query=Delhi")
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body).toEqual({
        ok: true,
        data: {
          query: "Delhi",
          status: "unavailable",
          candidates: [],
          reason: expect.any(String),
        },
      });
      expect(JSON.stringify(body)).not.toContain(TEST_SECRET_KEY);
      expect(errorSpy).not.toHaveBeenCalled();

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

    it("28. invalid query rejects with HTTP 400 and never triggers provider I/O", async () => {
      const spyProvider = {
        autosuggestCitiesWithMappls: jest.fn(),
      };
      await expect(
        searchCitiesByQuery("a", { provider: spyProvider })
      ).rejects.toThrow(ValidationError);
      expect(spyProvider.autosuggestCitiesWithMappls).not.toHaveBeenCalled();

      for (const url of [
        "http://localhost:3000/api/location/autosuggest",
        "http://localhost:3000/api/location/autosuggest?query=a",
        `http://localhost:3000/api/location/autosuggest?query=${"x".repeat(46)}`,
        "http://localhost:3000/api/location/autosuggest?query=Delhi&query=Pune",
      ]) {
        const res = await GET(new Request(url));
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.ok).toBe(false);
        expect(body.error.code).toBe("VALIDATION_ERROR");
      }
      expect(autosuggestProvider.autosuggestCitiesWithMappls).not.toHaveBeenCalled();
    });

    it("29. enforces server-only provider guard and confirms zero backend imports in frontend modules", async () => {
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
      try {
        const outcome = await autosuggestProvider.autosuggestCitiesWithMappls("Delhi");
        expect(outcome.status).toBe("unavailable");
        expect(outcome.candidates).toEqual([]);
        expect(outcome.reason).toMatch(/server/i);
      } finally {
        if (hadWindow) {
          globalWithWindow.window = prevWindow;
        } else {
          delete globalWithWindow.window;
        }
      }
    });
  });
});
