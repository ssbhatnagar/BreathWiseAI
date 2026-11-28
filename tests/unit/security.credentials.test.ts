/**
 * @jest-environment node
 */
import fs from "node:fs";
import path from "node:path";
import { POST as dailyRoutinePost } from "@/app/api/recommendations/daily-routine/route";
import { POST as outdoorAirQualityPost } from "@/app/api/air-quality/outdoor/route";
import { GET as autosuggestGet } from "@/app/api/location/autosuggest/route";
import { POST as reverseGeocodePost } from "@/app/api/location/reverse-geocode/route";
import { fetchCpcbObservations } from "@/backend/providers/cpcb.provider";
import { requestGeminiStructuredGuidance } from "@/backend/providers/gemini.provider";
import { autosuggestCitiesWithMappls } from "@/backend/providers/mappls-autosuggest.provider";
import { reverseGeocodeWithMappls } from "@/backend/providers/mappls.provider";
import { fetchOpenAqObservations } from "@/backend/providers/openaq.provider";
import {
  getCpcbApiKey,
  getGeminiApiKey,
  getMapplsRestKey,
  getOpenAqApiKey,
} from "@/backend/validators/env";

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("P2 Final Security Remediation: Server-Side Credentials & Exposure Audit", () => {
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    DATA_GOV_IN_API_KEY: process.env.DATA_GOV_IN_API_KEY,
    OPENAQ_API_KEY: process.env.OPENAQ_API_KEY,
    MAPPLS_REST_KEY: process.env.MAPPLS_REST_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEONAMES_USERNAME: process.env.GEONAMES_USERNAME,
  };

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
    jest.restoreAllMocks();
  });

  it("1–5. reads all four provider credentials strictly from server env and handles missing credentials safely", async () => {
    expect(getCpcbApiKey({})).toBeNull();
    expect(getCpcbApiKey({ DATA_GOV_IN_API_KEY: "  " })).toBeNull();
    expect(getCpcbApiKey({ DATA_GOV_IN_API_KEY: " dummy-cpcb " })).toBe(
      "dummy-cpcb"
    );

    expect(getOpenAqApiKey({})).toBeNull();
    expect(getMapplsRestKey({})).toBeNull();
    expect(getGeminiApiKey({})).toBeNull();

    delete process.env.DATA_GOV_IN_API_KEY;
    delete process.env.OPENAQ_API_KEY;
    delete process.env.MAPPLS_REST_KEY;
    delete process.env.GEMINI_API_KEY;

    const noFetch = jest.fn();
    await expect(
      fetchCpcbObservations({ fetchImpl: noFetch as unknown as typeof fetch })
    ).rejects.toMatchObject({ code: "CPCB_CONFIG_ERROR" });

    expect(
      await fetchOpenAqObservations(
        { latitude: 28.6139, longitude: 77.209, bypassCache: true },
        { fetchImpl: noFetch as unknown as typeof fetch }
      )
    ).toMatchObject({ status: "unconfigured" });

    expect(
      await reverseGeocodeWithMappls(
        { latitude: 28.6139, longitude: 77.209 },
        { fetchImpl: noFetch as unknown as typeof fetch }
      )
    ).toMatchObject({ status: "unavailable" });

    expect(
      await autosuggestCitiesWithMappls("Delhi", {
        fetchImpl: noFetch as unknown as typeof fetch,
      })
    ).toMatchObject({ status: "unavailable", candidates: [] });

    expect(
      await requestGeminiStructuredGuidance({
        systemInstruction: "sys",
        userPrompt: "usr",
        responseJsonSchema: { type: "object" },
        fetchImpl: noFetch as unknown as typeof fetch,
      })
    ).toEqual({ ok: false, reason: "missing_api_key", model: null });

    expect(noFetch).not.toHaveBeenCalled();
  });

  it("6 & 8. never leaks dummy credentials in API responses or console logs even when upstream URLs/errors fail", async () => {
    const DUMMY_CPCB = "DUMMY_CPCB_SENTINEL_999";
    const DUMMY_OPENAQ = "DUMMY_OPENAQ_SENTINEL_999";
    const DUMMY_MAPPLS = "DUMMY_MAPPLS_SENTINEL_999";
    const DUMMY_GEMINI = "DUMMY_GEMINI_SENTINEL_999";

    process.env.DATA_GOV_IN_API_KEY = DUMMY_CPCB;
    process.env.OPENAQ_API_KEY = DUMMY_OPENAQ;
    process.env.MAPPLS_REST_KEY = DUMMY_MAPPLS;
    process.env.GEMINI_API_KEY = DUMMY_GEMINI;

    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("data.gov.in")) {
        throw new Error(`network failure reaching ${url}`);
      }
      if (url.includes("mappls.com")) {
        return new Response(`bad access_token=${DUMMY_MAPPLS}`, { status: 401 });
      }
      return new Response(`bad key ${DUMMY_GEMINI} ${DUMMY_OPENAQ}`, {
        status: 403,
      });
    }) as unknown as typeof fetch;

    const aqiRes = await outdoorAirQualityPost(
      new Request("http://localhost:3000/api/air-quality/outdoor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude: 28.6139, longitude: 77.209 }),
      })
    );
    const aqiText = await aqiRes.text();
    expect(aqiText).not.toContain(DUMMY_CPCB);
    expect(aqiText).not.toContain(DUMMY_OPENAQ);

    const revRes = await reverseGeocodePost(
      new Request("http://localhost:3000/api/location/reverse-geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude: 28.6139, longitude: 77.209 }),
      })
    );
    expect(await revRes.text()).not.toContain(DUMMY_MAPPLS);

    const autoRes = await autosuggestGet(
      new Request("http://localhost:3000/api/location/autosuggest?q=Delhi")
    );
    expect(await autoRes.text()).not.toContain(DUMMY_MAPPLS);

    const routineRes = await dailyRoutinePost(
      new Request("http://localhost:3000/api/recommendations/daily-routine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: null }),
      })
    );
    const routineText = await routineRes.text();
    expect(routineText).not.toContain(DUMMY_GEMINI);
    expect(JSON.parse(routineText).data.aiEnhancement.mode).toBe(
      "deterministic_fallback"
    );

    const logged = [
      ...logSpy.mock.calls.flat(),
      ...warnSpy.mock.calls.flat(),
      ...errSpy.mock.calls.flat(),
    ].join(" ");
    expect(logged).not.toContain(DUMMY_CPCB);
    expect(logged).not.toContain(DUMMY_OPENAQ);
    expect(logged).not.toContain(DUMMY_MAPPLS);
    expect(logged).not.toContain(DUMMY_GEMINI);
  });

  it("7. confirms zero hardcoded credentials, NEXT_PUBLIC_ secret leaks, or server env imports across frontend code", () => {
    const root = process.cwd();
    const frontendFiles = collectTsFiles(path.join(root, "src", "frontend"));
    const srcFiles = collectTsFiles(path.join(root, "src"));

    for (const file of frontendFiles) {
      const text = fs.readFileSync(file, "utf8");
      expect(text).not.toMatch(
        /DATA_GOV_IN_API_KEY|OPENAQ_API_KEY|MAPPLS_REST_KEY|GEMINI_API_KEY|GEONAMES_USERNAME|NEXT_PUBLIC_(?:CPCB|DATA_GOV|OPENAQ|MAPPLS|GEMINI|GEONAMES)/
      );
    }

    for (const file of srcFiles) {
      const text = fs.readFileSync(file, "utf8");
      expect(text).not.toMatch(/579b46|AIzaSy|AQ\.Ab8/i);
    }
  });
});
