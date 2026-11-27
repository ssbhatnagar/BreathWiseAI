"use client";

import { Button } from "@/frontend/components/ui/Button";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";
import { useGpsLocation } from "@/frontend/hooks/useGpsLocation";
import type {
  AcquireGpsLocationOptions,
  GeolocationErrorCode,
  GpsAcquisitionError,
} from "@/frontend/services/geolocation.client";
import type { UserLocation } from "@/shared/types/location";
import styles from "./GpsLocationControl.module.css";

export interface GpsLocationControlProps {
  acquisitionOptions?: AcquireGpsLocationOptions;
  onLocationChange?: (location: UserLocation) => void;
  onManualSelectRequest?: () => void;
  initialManualLocation?: unknown;
}

const ERROR_TITLES: Record<GeolocationErrorCode, string> = {
  GEOLOCATION_UNSUPPORTED: "Browser geolocation unsupported",
  PERMISSION_DENIED: "Location permission denied",
  PERMISSION_DISMISSED: "Location permission prompt dismissed",
  PERMISSION_NOT_GRANTED: "Location access not granted",
  POSITION_UNAVAILABLE: "GPS location unavailable",
  TIMEOUT: "GPS request timed out",
  INVALID_LOCATION_DATA: "Invalid GPS reading",
  UNKNOWN_GEOLOCATION_ERROR: "GPS acquisition failed",
};

function formatErrorDescription(error: GpsAcquisitionError): string {
  return error.guidance ? `${error.message} ${error.guidance}` : error.message;
}

function getGpsButtonLabel(
  gpsStatus: "idle" | "loading" | "success" | "error",
  selectedLocation: UserLocation | null
): string {
  if (gpsStatus === "error" || selectedLocation?.source === "GPS") {
    return "Retry GPS Location";
  }
  return "Use Current GPS Location";
}

/**
 * GPS-first location acquisition control with immediate manual city fallback and explicit retry.
 */
export function GpsLocationControl({
  acquisitionOptions,
  onLocationChange,
  onManualSelectRequest,
  initialManualLocation,
}: GpsLocationControlProps) {
  const {
    gpsStatus,
    isSupported,
    selectedLocation,
    error,
    canRetryGps,
    requestGpsLocation,
  } = useGpsLocation({
    acquisitionOptions,
    initialManualLocation,
    onLocationSelected: onLocationChange,
  });

  const handleGpsClick = () => {
    void requestGpsLocation();
  };

  return (
    <section
      className={styles.container}
      aria-labelledby="gps-location-heading"
    >
      <div className={styles.header}>
        <h2 id="gps-location-heading" className={styles.title}>
          Choose Your Location
        </h2>
        <p className={styles.subtitle}>
          Use your current GPS coordinates for hyper-local station accuracy, or select a city manually at any time.
        </p>
      </div>

      <div className={styles.actions}>
        <Button
          variant="primary"
          isLoading={gpsStatus === "loading"}
          disabled={!canRetryGps}
          onClick={handleGpsClick}
        >
          {getGpsButtonLabel(gpsStatus, selectedLocation)}
        </Button>

        <Button
          variant="secondary"
          onClick={() => onManualSelectRequest?.()}
        >
          Choose City Manually
        </Button>
      </div>

      {!isSupported ? (
        <StatusNotice
          variant="error"
          title="Browser geolocation unsupported"
          description="This browser does not support browser geolocation. Please choose a city manually to check air quality."
        />
      ) : gpsStatus === "loading" ? (
        <StatusNotice
          variant="loading"
          title="Requesting GPS location"
          description="Requesting your current location from the browser..."
        />
      ) : gpsStatus === "error" && error ? (
        <StatusNotice
          variant="error"
          title={ERROR_TITLES[error.code]}
          description={formatErrorDescription(error)}
        />
      ) : selectedLocation?.source === "GPS" ? (
        <StatusNotice
          variant="info"
          title="GPS location acquired"
          description={`Coordinates: ${selectedLocation.latitude}, ${selectedLocation.longitude} · Accuracy: ${selectedLocation.accuracyMeters} m`}
        />
      ) : selectedLocation?.source === "MANUAL" ? (
        <StatusNotice
          variant="info"
          title={`Manual city active: ${selectedLocation.city}`}
          description="You can use or retry GPS at any time to switch to precise coordinates."
        />
      ) : (
        <p className={styles.summary}>
          Click &ldquo;Use Current GPS Location&rdquo; when ready, or choose a city manually.
        </p>
      )}

      {gpsStatus === "error" && selectedLocation?.source === "MANUAL" ? (
        <p className={styles.summary}>
          Keeping your current selection: {selectedLocation.city}.
        </p>
      ) : null}
    </section>
  );
}
