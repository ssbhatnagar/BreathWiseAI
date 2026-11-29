"use client";

import Link from "next/link";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
} from "react";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";
import {
  useLocationSelection,
  type LocationOrigin,
  type UseLocationSelectionOptions,
} from "@/frontend/hooks/useLocationSelection";
import {
  useOutdoorAirQuality,
  type OutdoorAqiUiStatus,
  type UseOutdoorAirQualityOptions,
} from "@/frontend/hooks/useOutdoorAirQuality";
import {
  useOnboardingSession,
  writeOnboardingLocationContext,
} from "@/frontend/services/onboarding-context.client";
import type { AirQualityResponse, NormalizedPollutantReading } from "@/shared/types/api";
import type { CitySearchCandidate, UserLocation } from "@/shared/types/location";
import { formatDistanceKm } from "@/shared/utils/distance";
import styles from "./LocationOnboardingView.module.css";

export interface LocationOnboardingViewProps {
  onContinue?: (payload: {
    location: UserLocation;
    airQuality: AirQualityResponse | null;
  }) => void;
  locationOptions?: UseLocationSelectionOptions;
  airQualityOptions?: UseOutdoorAirQualityOptions;
  syncSession?: boolean;
}

function formatAqiMethodLabel(method: AirQualityResponse["aqiMethod"]): string {
  if (method === "official_cpcb") {
    return "Official CPCB";
  }
  if (method === "calculated_cpcb_breakpoints") {
    return "Calculated CPCB Sub-Index";
  }
  if (method === "cpcb_subindex_aggregation") {
    return "CPCB Sub-Index Aggregation";
  }
  return "CPCB";
}

function formatPollutantCard(reading: NormalizedPollutantReading): {
  valueText: string;
  rangeText: string | null;
} {
  const valueText = reading.value !== null ? String(reading.value) : "Unavailable";
  const rangeText =
    reading.min !== null && reading.max !== null
      ? `Range ${reading.min}–${reading.max}`
      : null;
  return { valueText, rangeText };
}

function formatObservedTimestamp(observedAt: string): string {
  const parsed = Date.parse(observedAt);
  if (Number.isNaN(parsed)) {
    return observedAt;
  }
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(parsed))} IST`;
}

function formatLocationHeadline(location: UserLocation): string {
  if (location.city && location.state) {
    return `${location.city}, ${location.state}`;
  }
  return location.city ?? "Precise GPS coordinates ready";
}

function renderActiveLocationSummary(
  location: UserLocation,
  origin: LocationOrigin
): ReactElement {
  const isGps = origin === "gps" && location.source === "GPS";

  return (
    <section
      className={styles.surfaceCard}
      aria-label="Active location summary"
      data-testid="active-location-summary"
    >
      <div className={styles.originBadgeRow}>
        <span className={isGps ? styles.originBadgeGps : styles.originBadgeManual}>
          {isGps ? "Device GPS Location" : "City Reference Point (GeoNames)"}
        </span>
        {isGps ? (
          <span className={styles.accuracyTag}>
            ±{Math.round(location.accuracyMeters)} m accuracy
          </span>
        ) : (
          <span className={styles.accuracyTag}>India · City centroid</span>
        )}
      </div>

      <h2 className={styles.locationHeadline}>{formatLocationHeadline(location)}</h2>

      <p className={styles.locationMetaText}>
        {isGps
          ? "Using browser GPS coordinates acquired on your request for nearest CPCB station lookup."
          : "Approximation notice: Outdoor air quality reflects the nearest eligible CPCB station from this GeoNames city reference point rather than street-level GPS."}
      </p>
    </section>
  );
}

function renderOutdoorAqiBody(params: {
  aqiState: OutdoorAqiUiStatus;
  data: AirQualityResponse | null;
  errorReason: string | null;
  isRefreshing: boolean;
  locationOrigin: LocationOrigin | null;
  onRetry: () => void;
}): ReactElement {
  const { aqiState, data, errorReason, isRefreshing, locationOrigin, onRetry } = params;

  if (aqiState === "initial") {
    return (
      <div className={styles.alertBoxInfo}>
        <span>
          Choose GPS or search a city to inspect the nearest CPCB station and live outdoor air quality.
        </span>
      </div>
    );
  }

  if (aqiState === "loading") {
    return (
      <div className={styles.skeletonGroup} aria-busy="true" aria-live="polite">
        <div className={styles.skeletonBarLg} />
        <div className={styles.skeletonBarSm} />
        <p className={styles.locationMetaText}>
          Fetching nearest CPCB outdoor air-quality station…
        </p>
      </div>
    );
  }

  if (aqiState === "network_error" || aqiState === "provider_error") {
    return (
      <div className={styles.alertBoxError} role="alert">
        <span>{errorReason ?? "Unable to load outdoor air quality."}</span>
        <button
          type="button"
          className={`${styles.inlineActionBtn} ${styles.focusable}`}
          onClick={onRetry}
        >
          Retry AQI check
        </button>
      </div>
    );
  }

  if (aqiState === "no_station" || !data || data.station === null) {
    return (
      <div className={styles.alertBoxWarn} role="status">
        <div>
          <strong>No CPCB Station Nearby</strong>
          <p className={styles.locationMetaText}>
            {data?.reason ?? errorReason}
          </p>
        </div>
        <button
          type="button"
          className={`${styles.inlineActionBtn} ${styles.focusable}`}
          onClick={onRetry}
        >
          Retry AQI check
        </button>
      </div>
    );
  }

  const isStale = data.status === "stale";
  const distanceLabel =
    locationOrigin === "manual_city_reference"
      ? "Distance from selected city reference point"
      : "Distance from device GPS";

  return (
    <>
      {isRefreshing && (
        <div className={styles.alertBoxInfo} aria-live="polite">
          <span>Refreshing live CPCB reading…</span>
        </div>
      )}

      {isStale && (
        <div className={styles.alertBoxWarn} role="status">
          <span>
            <strong>STALE READING:</strong>{" "}
            {data.reason ?? "Observation is older than 2 hours."}
          </span>
        </div>
      )}

      <div className={styles.aqiHeroGrid}>
        <div className={styles.aqiScoreBlock}>
          {data.aqi !== null ? (
            <>
              <span className={styles.aqiNumber}>{data.aqi}</span>
              <span className={styles.aqiCategoryBadge}>
                {data.aqiCategory ?? "Reported"}
              </span>
            </>
          ) : (
            <span className={styles.aqiUnavailableTitle}>AQI Unavailable</span>
          )}
        </div>

        <div className={styles.accuracyTag}>
          {formatAqiMethodLabel(data.aqiMethod)}
          {data.dominantPollutant ? ` · Dominant: ${data.dominantPollutant}` : ""}
          {data.aqiSource ? ` · AQI Source: ${data.aqiSource}` : ""}
        </div>
      </div>

      {data.aqi === null && (data.reason || data.aqiStatus === "UNAVAILABLE") && (
        <div className={styles.alertBoxWarn} role="status">
          <div>
            <span>
              {data.reason ??
                "Official CPCB overall AQI could not be verified for this station snapshot."}
            </span>
            {data.aqiStatus !== "SEVERE_THRESHOLD_EXCEEDED" && (
              <p className={styles.pollutantSubtext}>
                The nearest monitoring station and observation timestamp are shown below.
                Overall AQI is withheld because verified overall AQI or complete CPCB-compliant
                pollutant criteria were not satisfied—pollutant snapshot figures are not an
                overall AQI score.
              </p>
            )}
          </div>
        </div>
      )}

      {data.station && (
        <div className={styles.stationMetaBox}>
          <span className={styles.stationName}>{data.station.name}</span>
          <div className={styles.stationDetailsLine}>
            <span>
              {data.station.city}, {data.station.state}
            </span>
            <span className={styles.distanceHighlight}>
              {distanceLabel}:{" "}
              <strong>{formatDistanceKm(data.station.distanceKm)}</strong>
            </span>
          </div>
          {data.station.observedAt && (
            <span className={styles.pollutantSubtext}>
              Observed: {formatObservedTimestamp(data.station.observedAt)}
            </span>
          )}
          <span className={styles.pollutantSubtext}>
            Freshness: {data.freshness}
          </span>
        </div>
      )}

      {data.pollutants.length > 0 && (
        <div className={styles.pollutantGrid}>
          {data.pollutants.map((reading, idx) => {
            const { valueText, rangeText } = formatPollutantCard(reading);
            const isVerifiedSubIndex =
              reading.valueSemantic === "unverified_provider_snapshot" &&
              !reading.unit &&
              data.aqiMethod === "cpcb_subindex_aggregation" &&
              reading.status === "available";
            const supplementary = reading.supplementaryConcentration;

            return (
              <div
                key={`${reading.pollutantId}-${reading.source ?? idx}`}
                className={styles.pollutantTile}
              >
                <span className={styles.pollutantLabel}>{reading.pollutantId}</span>
                <div className={styles.pollutantValueRow}>
                  <span className={styles.pollutantValue}>{valueText}</span>
                  {reading.unit && (
                    <span className={styles.pollutantUnit}>{reading.unit}</span>
                  )}
                </div>
                {rangeText && (
                  <span className={styles.pollutantSubtext}>{rangeText}</span>
                )}
                {reading.valueSemantic === "unverified_provider_snapshot" && (
                  <span className={styles.pollutantSubtext}>
                    {isVerifiedSubIndex
                      ? "CPCB Sub-Index (0–500)"
                      : reading.unit
                        ? reading.source === "OpenAQ v3"
                          ? "Measured (raw unit)"
                          : "Provider snapshot"
                        : "Unverified snapshot (unit omitted)"}
                  </span>
                )}
                {(reading.source || reading.observedAt || reading.freshness === "STALE") && (
                  <span className={styles.pollutantSubtext}>
                    {reading.source ? reading.source : ""}
                    {reading.observedAt
                      ? `${reading.source ? " · " : ""}${formatObservedTimestamp(
                          reading.observedAt
                        )}`
                      : ""}
                    {reading.freshness === "STALE" && typeof reading.ageHours === "number"
                      ? ` · Stale (${reading.ageHours.toFixed(1)}h old)`
                      : ""}
                  </span>
                )}
                {supplementary && (
                  <div className={styles.pollutantSupplementaryBox}>
                    <span className={styles.pollutantSupplementaryValue}>
                      {supplementary.value} {supplementary.unit}
                    </span>
                    <span className={styles.pollutantSubtext}>
                      {supplementary.source} · {formatObservedTimestamp(supplementary.observedAt)}
                      {supplementary.freshness === "STALE"
                        ? ` · Stale (${supplementary.ageHours.toFixed(1)}h old)`
                        : ""}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {data.nearbySupplementaryStation && (
        <div
          className={styles.stationMetaBox}
          data-testid="nearby-openaq-supplementary"
        >
          <span className={styles.pollutantLabel}>
            Nearby Measured Concentrations · {data.nearbySupplementaryStation.source}
          </span>
          <span className={styles.stationName}>
            {data.nearbySupplementaryStation.stationName}
          </span>
          <span className={styles.pollutantSubtext}>
            {formatDistanceKm(data.nearbySupplementaryStation.distanceKm)} away ·{" "}
            {formatObservedTimestamp(data.nearbySupplementaryStation.observedAt)}
            {data.nearbySupplementaryStation.freshness === "STALE"
              ? ` · Stale (${data.nearbySupplementaryStation.ageHours.toFixed(1)}h old)`
              : ` · ${data.nearbySupplementaryStation.freshness}`}
          </span>
          <div className={styles.pollutantGrid}>
            {data.nearbySupplementaryStation.pollutants.map((item) => (
              <div key={item.pollutantId} className={styles.pollutantTile}>
                <span className={styles.pollutantLabel}>{item.pollutantId}</span>
                <div className={styles.pollutantValueRow}>
                  <span className={styles.pollutantValue}>{item.value ?? "Unavailable"}</span>
                  {item.unit && <span className={styles.pollutantUnit}>{item.unit}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className={styles.pollutantSubtext}>
        Source: {data.source} · Auto-updates every 15 min while active
      </p>
    </>
  );
}

/**
 * Screen 2 onboarding experience coordinating explicit GPS acquisition,
 * Indian city search + GeoNames resolution, and live P1-A CPCB air quality.
 */
export function LocationOnboardingView({
  onContinue,
  locationOptions,
  airQualityOptions,
  syncSession,
}: LocationOnboardingViewProps): ReactElement {
  const shouldSyncSession =
    syncSession ?? (!locationOptions && !airQualityOptions && !onContinue);

  const {
    selectedLocation: hookSelectedLocation,
    locationOrigin: hookLocationOrigin,
    workflowStatus,
    isGpsSupported,
    gpsError,
    manualError,
    searchQuery,
    searchStatus,
    candidates,
    searchValidationError,
    searchError,
    requestGpsLocation,
    setSearchQuery,
    clearCitySearch,
    selectCityCandidate,
  } = useLocationSelection(locationOptions);

  const clientGpsSupported = useSyncExternalStore(
    () => () => {},
    () => isGpsSupported,
    () => true
  );

  const session = useOnboardingSession();
  const restoredLocation = shouldSyncSession ? session.selectedLocation : null;
  const restoredOrigin = shouldSyncSession ? session.locationOrigin : null;
  const selectedLocation = hookSelectedLocation ?? restoredLocation;
  const locationOrigin = hookSelectedLocation
    ? hookLocationOrigin
    : restoredOrigin;

  const { aqiState, data, errorReason, isRefreshing, refresh } =
    useOutdoorAirQuality(selectedLocation, airQualityOptions);

  const cachedAirQuality =
    shouldSyncSession &&
    !hookSelectedLocation &&
    (aqiState === "initial" || aqiState === "loading")
      ? session.latestAirQuality
      : null;
  const effectiveAirQuality = data ?? cachedAirQuality;
  const effectiveAqiState: OutdoorAqiUiStatus =
    data !== null || !cachedAirQuality
      ? aqiState
      : cachedAirQuality.status === "unavailable" &&
          cachedAirQuality.station === null
        ? "no_station"
        : cachedAirQuality.status === "fresh"
          ? "fresh"
          : cachedAirQuality.status === "stale"
            ? "stale"
            : "unavailable";

  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isDropdownDismissed, setIsDropdownDismissed] = useState(false);
  const [confirmedNote, setConfirmedNote] = useState<string | null>(null);
  const activeVisualLocation = selectedLocation ?? session.draft.visualLocation;
  const displayedConfirmedNote =
    confirmedNote ??
    (shouldSyncSession && session.locationConfirmed && selectedLocation
      ? `Location confirmed: ${formatLocationHeadline(selectedLocation)}.`
      : null);

  useEffect(() => {
    if (!shouldSyncSession) {
      return;
    }
    if (hookSelectedLocation) {
      writeOnboardingLocationContext({
        location: hookSelectedLocation,
        origin: hookLocationOrigin,
        airQuality: data,
      });
    } else if (session.selectedLocation && data !== null) {
      writeOnboardingLocationContext({
        location: session.selectedLocation,
        origin: session.locationOrigin,
        airQuality: data,
      });
    }
  }, [
    shouldSyncSession,
    hookSelectedLocation,
    hookLocationOrigin,
    session.selectedLocation,
    session.locationOrigin,
    data,
  ]);

  const isBusyLocating =
    workflowStatus === "acquiring_gps" || workflowStatus === "resolving_city";
  const canShowCandidates =
    !isDropdownDismissed && searchStatus === "success" && candidates.length > 0;

  const activeDescendantId =
    canShowCandidates && highlightedIndex >= 0
      ? `city-option-${candidates[highlightedIndex]?.eLoc ?? ""}`
      : undefined;

  const handleCandidatePick = (candidate: CitySearchCandidate) => {
    setIsDropdownDismissed(true);
    setHighlightedIndex(-1);
    setConfirmedNote(null);
    void selectCityCandidate(candidate);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!canShowCandidates) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        prev < candidates.length - 1 ? prev + 1 : 0
      );
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : candidates.length - 1
      );
      return;
    }

    if (event.key === "Enter" && highlightedIndex >= 0) {
      event.preventDefault();
      const chosen = candidates[highlightedIndex];
      if (chosen) {
        handleCandidatePick(chosen);
      }
      return;
    }

    if (event.key === "Escape") {
      setIsDropdownDismissed(true);
      setHighlightedIndex(-1);
    }
  };

  const handleContinueClick = () => {
    if (!selectedLocation) {
      return;
    }
    if (shouldSyncSession) {
      writeOnboardingLocationContext({
        location: selectedLocation,
        origin: locationOrigin,
        airQuality: effectiveAirQuality,
        confirmed: true,
      });
    }
    setConfirmedNote(
      `Location confirmed: ${formatLocationHeadline(selectedLocation)}.`
    );
    onContinue?.({
      location: selectedLocation,
      airQuality: effectiveAirQuality,
    });
  };

  return (
    <div className={styles.pageRoot}>
      <a href="#main-content" className={styles.skipLink}>
        Skip to main content
      </a>
      <div className={styles.atmosphereBackdrop} aria-hidden="true" />

      <div className={styles.container}>
        <header className={styles.topBar}>
          <div className={styles.brandGroup}>
            <nav aria-label="Location onboarding navigation">
              <Link
                href="/onboarding/welcome"
                aria-label="Back to welcome"
                className={`${styles.backWelcomeLink} ${styles.focusable}`}
              >
                <span aria-hidden="true">←</span>
              </Link>
            </nav>
            <span className={styles.brandIcon} aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 14c3.5-4.5 7-6 11-6 2.5 0 4.5 1.5 5 3.5-3.5.5-6.5 2.5-8.5 5.5C9 17.5 6 16.5 4 14Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className={styles.brandText}>BreatheWise AI</span>
          </div>

          <div className={styles.stepCluster} aria-label="Onboarding progress: Step 1 of 5">
            <span className={styles.guidedTag}>GUIDED</span>
            <span className={styles.stepPillText}>Step 1 of 5</span>
            <span className={styles.stepTrack} aria-hidden="true">
              <span className={styles.stepDotActive} />
              <span className={styles.stepDot} />
              <span className={styles.stepDot} />
              <span className={styles.stepDot} />
              <span className={styles.stepDot} />
            </span>
          </div>
        </header>

        <AtmosphericBackdropHero
          stage="location"
          location={activeVisualLocation}
          variant="hero"
          size="compact"
          eyebrow="Outdoor Baseline"
          title={
            activeVisualLocation?.city
              ? `${activeVisualLocation.city} Horizon`
              : "Indian Urban Context"
          }
          subtitle={
            selectedLocation
              ? "City-matched atmospheric visual layer synced with your active location."
              : "Visual backdrop updates automatically once you choose GPS or an Indian city."
          }
        />

        <section className={styles.heroBlock}>
          <span className={styles.eyebrow}>Location &amp; Outdoor Air Quality</span>
          <h1 className={styles.heading}>Set your location</h1>
          <p className={styles.subtitle}>
            Inspect live CPCB outdoor air quality from your device GPS or search any Indian city reference point.
          </p>
        </section>

        <main className={styles.mainGrid} id="main-content" tabIndex={-1}>
          <div className={styles.controlsColumn}>
            <button
              type="button"
              className={`${styles.gpsCardButton} ${styles.focusable}`}
              onClick={() => {
                setConfirmedNote(null);
                void requestGpsLocation();
              }}
              disabled={!clientGpsSupported || isBusyLocating}
            >
              <span className={styles.gpsCardLeading}>
                <span className={styles.gpsIconCircle} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
                    <path
                      d="M12 2v3m0 14v3M2 12h3m14 0h3"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <span className={styles.gpsCardCopy}>
                  <span className={styles.gpsPillTag}>OPTIONAL · FASTEST</span>
                  <span className={styles.gpsCardTitle}>
                    {workflowStatus === "acquiring_gps"
                      ? "Acquiring GPS location…"
                      : "Use Current GPS Location"}
                  </span>
                  <span className={styles.gpsCardHint}>
                    Acquires precise coordinates only when requested
                  </span>
                </span>
              </span>
              <span className={styles.gpsChevron} aria-hidden="true">
                →
              </span>
            </button>

            {!clientGpsSupported && (
              <div className={styles.alertBoxWarn} role="status">
                <span>
                  Browser geolocation is unavailable in this environment. Search and select an Indian city below.
                </span>
              </div>
            )}

            {gpsError && (
              <div className={styles.alertBoxError} role="alert">
                <span>{gpsError.message}</span>
                {clientGpsSupported && (
                  <button
                    type="button"
                    className={`${styles.inlineActionBtn} ${styles.focusable}`}
                    onClick={() => void requestGpsLocation()}
                  >
                    Try GPS again
                  </button>
                )}
              </div>
            )}

            <div className={styles.dividerRow} aria-hidden="true">
              <span className={styles.dividerLine} />
              <span>OR SEARCH CITY</span>
              <span className={styles.dividerLine} />
            </div>

            <div className={styles.searchPanel}>
              <label htmlFor="manual-city-combobox" className={styles.searchLabel}>
                Search Indian city
              </label>

              <div className={styles.searchInputShell}>
                <span className={styles.searchLeadingIcon} aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
                    <path
                      d="m16.5 16.5 4 4"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>

                <input
                  id="manual-city-combobox"
                  type="text"
                  role="combobox"
                  aria-label="Search Indian city"
                  aria-autocomplete="list"
                  aria-expanded={canShowCandidates}
                  aria-controls="city-suggestions-listbox"
                  aria-activedescendant={activeDescendantId}
                  className={styles.searchInput}
                  placeholder="Type city name (e.g. Pune, Bengaluru, Jaipur)…"
                  value={searchQuery}
                  onChange={(event) => {
                    setIsDropdownDismissed(false);
                    setHighlightedIndex(-1);
                    setConfirmedNote(null);
                    setSearchQuery(event.target.value);
                  }}
                  onKeyDown={handleSearchKeyDown}
                />

                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear city search"
                    className={`${styles.clearSearchBtn} ${styles.focusable}`}
                    onClick={() => {
                      setIsDropdownDismissed(true);
                      setHighlightedIndex(-1);
                      clearCitySearch();
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>

              {searchValidationError && (
                <p className={styles.locationMetaText} role="status">
                  {searchValidationError}
                </p>
              )}

              {searchStatus === "loading" && (
                <p className={styles.locationMetaText} role="status">
                  Searching Indian cities…
                </p>
              )}

              {workflowStatus === "resolving_city" && (
                <p className={styles.locationMetaText} role="status">
                  Resolving city reference coordinates via GeoNames…
                </p>
              )}

              {searchStatus === "empty" && (
                <p className={styles.locationMetaText} role="status">
                  No matching Indian cities found.
                </p>
              )}

              {searchError && (
                <div className={styles.alertBoxError} role="alert">
                  <span>{searchError}</span>
                </div>
              )}

              {manualError && (
                <div className={styles.alertBoxError} role="alert">
                  <span>{manualError}</span>
                </div>
              )}

              <p className={styles.srOnly} aria-live="polite">
                {canShowCandidates
                  ? `${candidates.length} city suggestion${candidates.length === 1 ? "" : "s"} available. Use arrow keys to navigate and Enter to select.`
                  : ""}
              </p>

              {canShowCandidates && (
                <ul
                  id="city-suggestions-listbox"
                  role="listbox"
                  aria-label="Indian city suggestions"
                  className={styles.listbox}
                >
                  {candidates.map((candidate, index) => {
                    const isHighlighted = index === highlightedIndex;
                    const regionParts = [candidate.district, candidate.state]
                      .filter(Boolean)
                      .join(", ");

                    return (
                      <li
                        key={candidate.eLoc || `cand-${index}`}
                        id={`city-option-${candidate.eLoc}`}
                        role="option"
                        aria-selected={isHighlighted}
                        className={`${styles.listboxOption} ${
                          isHighlighted ? styles.listboxOptionActive : ""
                        }`}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onClick={() => handleCandidatePick(candidate)}
                      >
                        <span className={styles.optionPrimary}>
                          {candidate.cityName}
                        </span>
                        {regionParts && (
                          <span className={styles.optionSecondary}>{regionParts}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {selectedLocation &&
              locationOrigin &&
              renderActiveLocationSummary(selectedLocation, locationOrigin)}
          </div>

          <div className={styles.telemetryColumn}>
            <section
              className={styles.surfaceCard}
              aria-label="Outdoor air quality telemetry"
              data-testid="outdoor-aqi-card"
            >
              <div className={styles.aqiHeaderRow}>
                <span className={styles.eyebrow}>CPCB Outdoor Air Quality</span>
                {selectedLocation && (
                  <button
                    type="button"
                    className={`${styles.refreshBtn} ${styles.focusable}`}
                    disabled={effectiveAqiState === "loading" || isRefreshing}
                    onClick={() => void refresh()}
                  >
                    {isRefreshing ? "Refreshing…" : "Refresh AQI"}
                  </button>
                )}
              </div>

              {renderOutdoorAqiBody({
                aqiState: effectiveAqiState,
                data: effectiveAirQuality,
                errorReason,
                isRefreshing,
                locationOrigin,
                onRetry: () => void refresh(),
              })}
            </section>
          </div>

          <div className={styles.actionsFooter}>
            <button
              type="button"
              className={`${styles.continueBtn} ${styles.focusable}`}
              disabled={!selectedLocation || isBusyLocating}
              onClick={handleContinueClick}
            >
              Continue
            </button>

            {displayedConfirmedNote && (
              <div className={styles.confirmedStack}>
                <p className={styles.alertBoxInfo} role="status">
                  <span>{displayedConfirmedNote}</span>
                </p>
                <Link
                  href="/onboarding/household"
                  className={`${styles.nextStepLink} ${styles.focusable}`}
                >
                  Next: Household Profile (Step 2 of 5) →
                </Link>
              </div>
            )}
          </div>
        </main>

        <footer className={styles.attributionFooter}>
          City reference coordinates provided via{" "}
          <a
            href="https://www.geonames.org/"
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.attributionLink} ${styles.focusable}`}
          >
            GeoNames
          </a>{" "}
          (CC BY 4.0) · Outdoor telemetry sourced from CPCB (data.gov.in) &amp; OpenAQ v3.
        </footer>
      </div>
    </div>
  );
}
