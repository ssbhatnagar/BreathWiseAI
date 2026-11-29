import { getGeminiApiKey, getGeminiModel } from "@/backend/validators/env";

export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_GEMINI_TIMEOUT_MS = 14000;
export const MAX_GEMINI_OUTPUT_TOKENS = 2400;
export const GEMINI_TEMPERATURE = 0.2;

export interface GeminiGuidanceRequest {
  systemInstruction: string;
  userPrompt: string;
  responseJsonSchema?: Record<string, unknown>;
  maxOutputTokens?: number;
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

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function extractCandidateText(payload: GeminiApiResponseShape): string | null {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return null;
  }

  const combined = stripJsonFences(
    parts
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("")
  );

  return combined.length > 0 ? combined : null;
}

/**
 * Calls the Google Gemini REST API strictly server-side using x-goog-api-key,
 * structured JSON output configuration, bounded token limits, and timeout abort handling.
 * Retries cleanly without responseJsonSchema on 400 schema rejection while keeping JSON MIME type.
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
  const maxOutputTokens = params.maxOutputTokens ?? MAX_GEMINI_OUTPUT_TOKENS;

  const controller = new AbortController();
  let didTimeout = false;
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

  const sendAttempt = async (includeSchema: boolean) => {
    const generationConfig: Record<string, unknown> = {
      temperature: GEMINI_TEMPERATURE,
      maxOutputTokens,
      responseMimeType: "application/json",
      ...(includeSchema && params.responseJsonSchema
        ? { responseJsonSchema: params.responseJsonSchema }
        : {}),
    };

    return fetchFn(endpoint, {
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
        generationConfig,
      }),
      signal: controller.signal,
    });
  };

  try {
    let response = await sendAttempt(Boolean(params.responseJsonSchema));

    if (!response.ok && response.status === 400 && params.responseJsonSchema) {
      response = await sendAttempt(false);
    }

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
