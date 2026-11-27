"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/frontend/components/ui/Button";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";
import {
  useManualCityLocation,
  type UseManualCityLocationOptions,
} from "@/frontend/hooks/useManualCityLocation";
import type {
  CitySearchCandidate,
  ManualUserLocation,
} from "@/shared/types/location";
import styles from "./ManualLocationControl.module.css";

export interface ManualLocationControlProps {
  selectedCandidate: CitySearchCandidate | null;
  resolveOptions?: UseManualCityLocationOptions;
  onResolvedLocation?: (location: ManualUserLocation) => void;
  onSwitchToGps?: () => void;
}

/**
 * Standalone B5 city reference resolver displaying coordinates, city-reference labeling,
 * GeoNames attribution, error recovery, and GPS switch action.
 */
export function ManualLocationControl({
  selectedCandidate,
  resolveOptions,
  onResolvedLocation,
  onSwitchToGps,
}: ManualLocationControlProps) {
  const { status, resolvedLocation, error, resolveCity } = useManualCityLocation({
    ...resolveOptions,
    onLocationResolved:
      onResolvedLocation ?? resolveOptions?.onLocationResolved,
  });

  const lastTriggeredRef = useRef<string | null>(null);

  useEffect(() => {
    if (!selectedCandidate) {
      return;
    }
    const key = `${selectedCandidate.eLoc}::${selectedCandidate.cityName}::${selectedCandidate.state ?? ""}`;
    if (lastTriggeredRef.current === key) {
      return;
    }
    lastTriggeredRef.current = key;

    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) {
          void resolveCity(selectedCandidate);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [selectedCandidate, resolveCity]);

  return (
    <section
      className={styles.container}
      aria-label="Manual city coordinates"
    >
      {status === "loading" ? (
        <StatusNotice
          variant="loading"
          title="Resolving city reference coordinates"
          description="Looking up reference coordinates for your selected city..."
        />
      ) : status === "error" && error ? (
        <StatusNotice
          variant="error"
          title="Unable to resolve city coordinates"
          description={error}
          actionLabel={selectedCandidate ? "Retry City Lookup" : undefined}
          onAction={
            selectedCandidate
              ? () => {
                  void resolveCity(selectedCandidate);
                }
              : undefined
          }
        />
      ) : status === "success" && resolvedLocation ? (
        <StatusNotice
          variant="info"
          title={`City reference selected: ${resolvedLocation.city}`}
          description={`Coordinates: ${resolvedLocation.latitude}, ${resolvedLocation.longitude}${resolvedLocation.state ? ` · ${resolvedLocation.state}` : ""}`}
        />
      ) : null}

      <p className={styles.referenceNote}>
        City reference point (not device GPS). Distance from selected city reference point is approximate.
      </p>

      <p className={styles.attribution}>
        City coordinate data powered by{" "}
        <a
          className={styles.attributionLink}
          href="https://www.geonames.org"
          rel="noopener noreferrer"
          target="_blank"
        >
          GeoNames
        </a>
        .
      </p>

      {onSwitchToGps ? (
        <div>
          <Button variant="secondary" onClick={onSwitchToGps}>
            Use GPS Instead
          </Button>
        </div>
      ) : null}
    </section>
  );
}
