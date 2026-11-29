import {
  DEFAULT_GEMINI_TIMEOUT_MS,
  requestGeminiStructuredGuidance,
} from "@/backend/providers/gemini.provider";
import {
  DEFAULT_GEMINI_MODEL,
  getGeminiApiKey,
  getGeminiModel,
} from "@/backend/validators/env";

describe("P1-D Gemini Env & Provider", () => {
  it("resolves server-only GEMINI_API_KEY and optional GEMINI_MODEL safely with fallback defaults", () => {
    expect(getGeminiApiKey({})).toBeNull();
    expect(getGeminiApiKey({ GEMINI_API_KEY: "   " })).toBeNull();
    expect(getGeminiApiKey({ GEMINI_API_KEY: "  test-secret-value  " })).toBe(
      "test-secret-value"
    );

    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-flash-lite-latest");
    expect(getGeminiModel({})).toBe(DEFAULT_GEMINI_MODEL);
    expect(getGeminiModel({ GEMINI_MODEL: "   " })).toBe(DEFAULT_GEMINI_MODEL);
    expect(getGeminiModel({ GEMINI_MODEL: "../unsafe/path" })).toBe(
      DEFAULT_GEMINI_MODEL
    );
    expect(getGeminiModel({ GEMINI_MODEL: "gemini-2.5-pro" })).toBe(
      "gemini-2.5-pro"
    );
  });

  it("returns missing_api_key immediately without calling fetch when key is absent", async () => {
    const fetchImpl = jest.fn();
    const res = await requestGeminiStructuredGuidance({
      systemInstruction: "Be concise.",
      userPrompt: "Plan guidance",
      responseJsonSchema: { type: "object" },
      envSource: {},
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(res).toEqual({
      ok: false,
      reason: "missing_api_key",
      model: null,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("calls Gemini REST endpoint with x-goog-api-key header (never query param) and extracts structured candidate text", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: '{"personalizedSummary":"Grounded summary text."}' }],
            },
          },
        ],
      }),
    });

    const res = await requestGeminiStructuredGuidance({
      systemInstruction: "Grounded advisor",
      userPrompt: "Delhi AQI 256",
      responseJsonSchema: { type: "object" },
      envSource: {
        GEMINI_API_KEY: "gemini-secret-123",
        GEMINI_MODEL: "gemini-2.5-flash",
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(res).toEqual({
      ok: true,
      rawText: '{"personalizedSummary":"Grounded summary text."}',
      model: "gemini-2.5-flash",
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
    );
    expect(url).not.toContain("gemini-secret-123");
    expect(url).not.toContain("key=");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "gemini-secret-123"
    );

    const parsedBody = JSON.parse(String(init.body)) as {
      generationConfig?: {
        maxOutputTokens?: number;
        responseMimeType?: string;
        temperature?: number;
      };
    };
    expect(parsedBody.generationConfig?.responseMimeType).toBe(
      "application/json"
    );
    expect(parsedBody.generationConfig?.maxOutputTokens).toBeLessThanOrEqual(
      2400
    );
    expect(parsedBody.generationConfig?.temperature).toBeLessThanOrEqual(0.3);
  });

  it("handles HTTP errors, unreadable JSON responses, empty candidates, network rejections, and timeouts cleanly", async () => {
    const httpErr = await requestGeminiStructuredGuidance({
      systemInstruction: "sys",
      userPrompt: "usr",
      responseJsonSchema: { type: "object" },
      envSource: { GEMINI_API_KEY: "k1" },
      fetchImpl: jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
      }) as unknown as typeof fetch,
    });
    expect(httpErr).toEqual({
      ok: false,
      reason: "upstream_error",
      model: DEFAULT_GEMINI_MODEL,
    });

    const badJsonBody = await requestGeminiStructuredGuidance({
      systemInstruction: "sys",
      userPrompt: "usr",
      responseJsonSchema: { type: "object" },
      envSource: { GEMINI_API_KEY: "k1" },
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError("bad");
        },
      }) as unknown as typeof fetch,
    });
    expect(badJsonBody).toEqual({
      ok: false,
      reason: "invalid_json",
      model: DEFAULT_GEMINI_MODEL,
    });

    const emptyParts = await requestGeminiStructuredGuidance({
      systemInstruction: "sys",
      userPrompt: "usr",
      responseJsonSchema: { type: "object" },
      envSource: { GEMINI_API_KEY: "k1" },
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ candidates: [{ content: { parts: [] } }] }),
      }) as unknown as typeof fetch,
    });
    expect(emptyParts).toEqual({
      ok: false,
      reason: "invalid_json",
      model: DEFAULT_GEMINI_MODEL,
    });

    const missingCandidates = await requestGeminiStructuredGuidance({
      systemInstruction: "sys",
      userPrompt: "usr",
      responseJsonSchema: { type: "object" },
      envSource: { GEMINI_API_KEY: "k1" },
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 123 }] } }],
        }),
      }) as unknown as typeof fetch,
    });
    expect(missingCandidates).toEqual({
      ok: false,
      reason: "invalid_json",
      model: DEFAULT_GEMINI_MODEL,
    });

    const missingArrayCandidates = await requestGeminiStructuredGuidance({
      systemInstruction: "sys",
      userPrompt: "usr",
      responseJsonSchema: { type: "object" },
      envSource: { GEMINI_API_KEY: "k1" },
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }) as unknown as typeof fetch,
    });
    expect(missingArrayCandidates).toEqual({
      ok: false,
      reason: "invalid_json",
      model: DEFAULT_GEMINI_MODEL,
    });

    const netReject = await requestGeminiStructuredGuidance({
      systemInstruction: "sys",
      userPrompt: "usr",
      responseJsonSchema: { type: "object" },
      envSource: { GEMINI_API_KEY: "k1" },
      fetchImpl: jest
        .fn()
        .mockRejectedValue(new Error("ENETUNREACH")) as unknown as typeof fetch,
    });
    expect(netReject).toEqual({
      ok: false,
      reason: "upstream_error",
      model: DEFAULT_GEMINI_MODEL,
    });

    expect(DEFAULT_GEMINI_TIMEOUT_MS).toBeGreaterThanOrEqual(4000);
    expect(DEFAULT_GEMINI_TIMEOUT_MS).toBeLessThanOrEqual(14000);

    jest.useFakeTimers();
    try {
      const fetchNever = jest.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          })
      );
      const pending = requestGeminiStructuredGuidance({
        systemInstruction: "sys",
        userPrompt: "usr",
        responseJsonSchema: { type: "object" },
        envSource: { GEMINI_API_KEY: "k1" },
        timeoutMs: 40,
        fetchImpl: fetchNever as unknown as typeof fetch,
      });
      jest.advanceTimersByTime(50);
      const timedOut = await pending;
      expect(timedOut).toEqual({
        ok: false,
        reason: "timeout",
        model: DEFAULT_GEMINI_MODEL,
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
