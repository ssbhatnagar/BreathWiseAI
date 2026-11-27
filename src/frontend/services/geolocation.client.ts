import type { GpsUserLocation } from "@/shared/types/location";
import { validateUserLocation } from "@/shared/validators/location.validator";

export type GeolocationErrorCode =
  | "GEOLOCATION_UNSUPPORTED"
  | "PERMISSION_DENIED"
  | "PERMISSION_DISMISSED"
  | "PERMISSION_NOT_GRANTED"
  | "POSITION_UNAVAILABLE"
  | "TIMEOUT"
  | "INVALID_LOCATION_DATA"
  | "UNKNOWN_GEOLOCATION_ERROR";

export interface GpsAcquisitionError {
  code: GeolocationErrorCode;
  message: string;
  guidance?: string;
}

export type GpsAcquisitionResult =
  | { ok: true; location: GpsUserLocation }
  | { ok: false; error: GpsAcquisitionError };

export type GeolocationLike = Pick<Geolocation, "getCurrentPosition">;
export type PermissionsLike = Pick<Permissions, "query">;

export interface AcquireGpsLocationOptions {
  timeoutMs?: number;
  enableHighAccuracy?: boolean;
  geolocation?: GeolocationLike | null;
  permissions?: PermissionsLike | null;
}

export const DEFAULT_GPS_TIMEOUT_MS = 10_000;

function resolveGeolocation(
  geolocation?: GeolocationLike | null
): GeolocationLike | null {
  if (geolocation !== undefined) {
    return geolocation !== null && typeof geolocation.getCurrentPosition === "function"
      ? geolocation
      : null;
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.geolocation &&
    typeof navigator.geolocation.getCurrentPosition === "function"
  ) {
    return navigator.geolocation;
  }

  return null;
}

function resolvePermissions(
  permissions?: PermissionsLike | null
): PermissionsLike | null {
  if (permissions !== undefined) {
    return permissions !== null && typeof permissions.query === "function"
      ? permissions
      : null;
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.permissions &&
    typeof navigator.permissions.query === "function"
  ) {
    return navigator.permissions;
  }

  return null;
}

function resolveTimeoutMs(timeoutMs?: number): number {
  if (typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    return timeoutMs;
  }
  return DEFAULT_GPS_TIMEOUT_MS;
}

async function classifyPermissionDenial(
  permissions: PermissionsLike | null
): Promise<GpsAcquisitionError> {
  if (permissions) {
    try {
      const status = await permissions.query({ name: "geolocation" });
      if (status?.state === "prompt") {
        return {
          code: "PERMISSION_DISMISSED",
          message: "Location permission prompt was dismissed before a choice was made.",
          guidance: "You can retry GPS anytime or choose your city manually.",
        };
      }
      if (status?.state === "denied") {
        return {
          code: "PERMISSION_DENIED",
          message: "Location permission was denied.",
          guidance:
            "Allow location access in your browser or site settings, then retry GPS, or choose your city manually.",
        };
      }
    } catch {
      // Some browsers reject Permissions API queries; avoid assuming explicit denial.
    }
  }

  return {
    code: "PERMISSION_NOT_GRANTED",
    message: "Location access was not granted.",
    guidance:
      "The prompt may have been dismissed or blocked in browser/site settings. You can retry GPS or choose your city manually.",
  };
}

async function mapPositionError(
  error: unknown,
  permissions: PermissionsLike | null
): Promise<GpsAcquisitionError> {
  const errorCode =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "number"
      ? (error as { code: number }).code
      : null;

  if (errorCode === 1) {
    return classifyPermissionDenial(permissions);
  }

  if (errorCode === 2) {
    return {
      code: "POSITION_UNAVAILABLE",
      message: "Your current GPS position is unavailable.",
      guidance: "Check your device location settings, retry GPS, or choose your city manually.",
    };
  }

  if (errorCode === 3) {
    return {
      code: "TIMEOUT",
      message: "GPS location request timed out.",
      guidance: "Retry GPS in a clearer signal area, or choose your city manually.",
    };
  }

  return {
    code: "UNKNOWN_GEOLOCATION_ERROR",
    message: "Unable to acquire your GPS location.",
    guidance: "You can retry GPS or choose your city manually.",
  };
}

function validateBrowserPosition(position: unknown): GpsAcquisitionResult {
  const rawCoords =
    typeof position === "object" && position !== null && "coords" in position
      ? (position as { coords?: unknown }).coords
      : null;

  if (typeof rawCoords !== "object" || rawCoords === null) {
    return {
      ok: false,
      error: {
        code: "INVALID_LOCATION_DATA",
        message: "Browser returned a malformed GPS position payload.",
        guidance: "Retry GPS or choose your city manually.",
      },
    };
  }

  const record = rawCoords as {
    latitude?: unknown;
    longitude?: unknown;
    accuracy?: unknown;
  };

  try {
    const validated = validateUserLocation({
      source: "GPS",
      granularity: "PRECISE",
      latitude: record.latitude,
      longitude: record.longitude,
      accuracyMeters: record.accuracy,
    }) as GpsUserLocation;

    return { ok: true, location: validated };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "INVALID_LOCATION_DATA",
        message:
          err instanceof Error
            ? err.message
            : "Browser returned invalid GPS coordinates or accuracy.",
        guidance: "Retry GPS or choose your city manually.",
      },
    };
  }
}

/**
 * Checks whether browser geolocation is available in the current environment or override.
 */
export function isGeolocationSupported(
  geolocation?: GeolocationLike | null
): boolean {
  return resolveGeolocation(geolocation) !== null;
}

/**
 * Requests a single high-accuracy browser GPS reading and returns a contract-validated result.
 */
export async function acquireGpsLocation(
  options?: AcquireGpsLocationOptions
): Promise<GpsAcquisitionResult> {
  const geolocation = resolveGeolocation(options?.geolocation);
  if (!geolocation) {
    return {
      ok: false,
      error: {
        code: "GEOLOCATION_UNSUPPORTED",
        message: "This browser does not support browser geolocation.",
        guidance: "Use manual city selection to continue.",
      },
    };
  }

  const permissions = resolvePermissions(options?.permissions);
  const positionOptions: PositionOptions = {
    enableHighAccuracy: options?.enableHighAccuracy ?? true,
    timeout: resolveTimeoutMs(options?.timeoutMs),
    maximumAge: 0,
  };

  return new Promise<GpsAcquisitionResult>((resolve) => {
    let settled = false;

    const finish = (result: GpsAcquisitionResult) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(result);
    };

    const handleSuccess: PositionCallback = (position) => {
      finish(validateBrowserPosition(position));
    };

    const handleError: PositionErrorCallback = (positionError) => {
      if (settled) {
        return;
      }
      settled = true;
      void mapPositionError(positionError, permissions).then((error) =>
        resolve({ ok: false, error })
      );
    };

    try {
      geolocation.getCurrentPosition(handleSuccess, handleError, positionOptions);
    } catch (err) {
      finish({
        ok: false,
        error: {
          code: "UNKNOWN_GEOLOCATION_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Unexpected browser geolocation error.",
          guidance: "You can retry GPS or choose your city manually.",
        },
      });
    }
  });
}
