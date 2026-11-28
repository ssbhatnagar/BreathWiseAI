/**
 * @jest-environment node
 */
import fs from "node:fs";
import path from "node:path";
import { POST as postOutdoorAqi } from "@/app/api/air-quality/outdoor/route";
import { GET as getAutosuggest } from "@/app/api/location/autosuggest/route";
import { POST as postManualGeocode } from "@/app/api/location/manual-geocode/route";
import { POST as postReverseGeocode } from "@/app/api/location/reverse-geocode/route";
import { POST as postDailyRoutine } from "@/app/api/recommendations/daily-routine/route";
import { buildAiEnhancedDailyRoutinePlan } from "@/backend/services/gemini-routine.service";
import { clearCpcbCache } from "@/backend/providers/cpcb.provider";

describe("Phase 6 Step 3 (T6): Security Boundaries & Error Sanitization Verification", () => {
  beforeEach(() => {
    clearCpcbCache();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("rejects malformed JSON across POST endpoints without leaking stack traces or server paths", async () => {
    const postHandlers = [
      ["outdoor", postOutdoorAqi],
      ["manual-geocode", postManualGeocode],
      ["reverse-geocode", postReverseGeocode],
      ["daily-routine", postDailyRoutine],
    ] as const;

    for (const [label, handler] of postHandlers) {
      const req = new Request(`http://localhost:3000/api/${label}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      });
      const res = await handler(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.error.message).toMatch(/Invalid JSON/i);
      const serialized = JSON.stringify(body);
      expect(serialized).not.toMatch(/at |stack|DATA_GOV_IN|GEMINI_API_KEY|MAPPLS/i);
    }
  });

  it("rejects out-of-range coordinates, invalid inputs, and duplicate query parameters", async () => {
    const badCoordsReq = new Request("http://localhost:3000/api/air-quality/outdoor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ latitude: 95, longitude: 200 }),
    });
    const badCoordsRes = await postOutdoorAqi(badCoordsReq);
    expect(badCoordsRes.status).toBe(400);

    const dupQueryReq = new Request(
      "http://localhost:3000/api/location/autosuggest?query=Pune&query=Delhi"
    );
    const dupQueryRes = await getAutosuggest(dupQueryReq);
    expect(dupQueryRes.status).toBe(400);

    const longDistReq = new Request(
      "http://localhost:3000/api/recommendations/daily-routine",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location: null,
          profile: { skippedSteps: [], fieldProvenance: {} },
          sustainabilityInput: { commuteDistanceKm: 9999, carpoolOccupants: 20 },
        }),
      }
    );
    const longDistRes = await postDailyRoutine(longDistReq);
    expect(longDistRes.status).toBe(400);
  });

  it("sanitizes unexpected runtime failures and missing provider credentials without exposing secrets", async () => {
    const origCpcb = process.env.DATA_GOV_IN_API_KEY;
    const origFetch = global.fetch;
    process.env.DATA_GOV_IN_API_KEY = "secret-cpcb-token-value";
    global.fetch = jest.fn(async () => {
      throw new Error(
        "ECONNREFUSED https://api.data.gov.in/?api-key=secret-cpcb-token-value"
      );
    }) as unknown as typeof fetch;

    try {
      const req = new Request("http://localhost:3000/api/air-quality/outdoor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude: 28.6139, longitude: 77.209 }),
      });
      const res = await postOutdoorAqi(req);
      expect(res.status).toBeGreaterThanOrEqual(500);
      const raw = JSON.stringify(await res.json());
      expect(raw).not.toContain("secret-cpcb-token-value");
      expect(raw).not.toContain("api-key=");
    } finally {
      global.fetch = origFetch;
      if (origCpcb === undefined) delete process.env.DATA_GOV_IN_API_KEY;
      else process.env.DATA_GOV_IN_API_KEY = origCpcb;
    }

    // Missing Gemini key falls back cleanly without failing or exposing credential names or raw GPS
    const origGemini = process.env.GEMINI_API_KEY;
    const origCpcbForPlan = process.env.DATA_GOV_IN_API_KEY;
    const origFetchForPlan = global.fetch;
    delete process.env.GEMINI_API_KEY;
    process.env.DATA_GOV_IN_API_KEY = "test-cpcb-key";
    global.fetch = jest.fn(async () =>
      new Response(JSON.stringify({ records: [] }), { status: 200 })
    ) as unknown as typeof fetch;

    try {
      const plan = await buildAiEnhancedDailyRoutinePlan({
        location: {
          source: "GPS",
          granularity: "PRECISE",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: 15,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: { skippedSteps: [], fieldProvenance: {} },
      });
      expect(plan.aiEnhancement?.mode).toBe("deterministic_fallback");
      expect(JSON.stringify(plan)).not.toContain("28.6139");
      expect(JSON.stringify(plan)).not.toContain("77.209");
      expect(JSON.stringify(plan)).not.toContain("GEMINI_API_KEY");
    } finally {
      global.fetch = origFetchForPlan;
      if (origCpcbForPlan !== undefined) process.env.DATA_GOV_IN_API_KEY = origCpcbForPlan;
      else delete process.env.DATA_GOV_IN_API_KEY;
      if (origGemini !== undefined) process.env.GEMINI_API_KEY = origGemini;
    }
  });

  it("contains zero NEXT_PUBLIC_ secret env usages, unsafe HTML injection, or eval calls in frontend source", () => {
    const frontendDir = path.join(process.cwd(), "src", "frontend");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(frontendDir);

    const violations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (/NEXT_PUBLIC_|dangerouslySetInnerHTML|innerHTML|eval\(|new Function/.test(content)) {
        violations.push(path.relative(process.cwd(), file));
      }
    }
    expect(violations).toEqual([]);
  });
});
