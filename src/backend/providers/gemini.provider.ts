import { getGeminiApiKey, getGeminiModel } from "@/backend/validators/env";

export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_GEMINI_TIMEOUT_MS = 6500;
export const MAX_GEMINI_OUTPUT_TOKENS = 700;
export const GEMINI_TEMPERATURE = 0.2;

export interface GeminiGuidanceRequest {
  systemInstruction: string;
  userPrompt: string;
  responseJsonSchema: Record<string, unknown>;
  envSource?: Record<string, string | undefined>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export type GeminiFailureReason =
  | "missing_api_key"
  | "timeout"
  | "upstream_error"
  | "invalid_json";

export type GeminiProviderResult =
  | {
      ok: true;
      rawText: string;
      model: string;
    }
  | {
      ok: false;
      reason: GeminiFailureReason;
      model: string | null;
    };

interface GeminiApiResponseShape {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: unknown;
      }>;
    };
  }>;
}

function extractCandidateText(payload: GeminiApiResponseShape): string | null {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return null;
  }

  const combined = parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("")
    .trim();

  return combined.length > 0 ? combined : null;
}

/**
 * Calls the Google Gemini REST API strictly server-side using x-goog-api-key,
 * structured JSON output configuration, bounded token limits, and timeout abort handling.
 * Never exposes or logs credentials.
 */
export async function requestGeminiStructuredGuidance(
  params: GeminiGuidanceRequest
): Promise<GeminiProviderResult> {
  const apiKey = getGeminiApiKey(params.envSource);
  if (!apiKey) {
    return {
      ok: false,
      reason: "missing_api_key",
      model: null,
    };
  }

  const model = getGeminiModel(params.envSource);
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const timeoutMs = params.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;

  const controller = new AbortController();
  let didTimeout = false;
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

  try {
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: params.systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: params.userPrompt }],
          },
        ],
        generationConfig: {
          temperature: GEMINI_TEMPERATURE,
          maxOutputTokens: MAX_GEMINI_OUTPUT_TOKENS,
          responseMimeType: "application/json",
          responseJsonSchema: params.responseJsonSchema,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        reason: "upstream_error",
        model,
      };
    }

    let payload: GeminiApiResponseShape;
    try {
      payload = (await response.json()) as GeminiApiResponseShape;
    } catch {
      return {
        ok: false,
        reason: "invalid_json",
        model,
      };
    }

    const rawText = extractCandidateText(payload);
    if (!rawText) {
      return {
        ok: false,
        reason: "invalid_json",
        model,
      };
    }

    return {
      ok: true,
      rawText,
      model,
    };
  } catch {
    return {
      ok: false,
      reason: didTimeout ? "timeout" : "upstream_error",
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}
