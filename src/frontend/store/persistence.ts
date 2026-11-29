import type { PersistedMvpPayload } from "./slices";

const STORAGE_KEY = "breathewise.mvp.state.v1";

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Safely reads persisted Redux state from localStorage after mount so SSR and initial hydration stay identical.
 * Contains only non-secret user workflow data; never stores API keys or credentials.
 */
export function loadPersistedMvpState(): Partial<PersistedMvpPayload> | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed) || parsed.version !== 1 || !isPlainRecord(parsed.data)) {
      return null;
    }
    return parsed.data as Partial<PersistedMvpPayload>;
  } catch {
    return null;
  }
}

export function savePersistedMvpState(state: PersistedMvpPayload): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        savedAtIso: new Date().toISOString(),
        data: state,
      })
    );
  } catch {
    // Ignore storage quota / restricted browsing mode failures safely.
  }
}

export function clearPersistedMvpState(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore restricted mode errors.
  }
}
