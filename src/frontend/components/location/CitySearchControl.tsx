"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { Button } from "@/frontend/components/ui/Button";
import { Input } from "@/frontend/components/ui/Input";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";
import {
  useCitySearch,
  type UseCitySearchOptions,
} from "@/frontend/hooks/useCitySearch";
import type { CitySearchCandidate } from "@/shared/types/location";
import { cn } from "@/shared/utils/cn";
import styles from "./CitySearchControl.module.css";

export interface CitySearchControlProps {
  searchOptions?: UseCitySearchOptions;
  onCandidateSelect?: (candidate: CitySearchCandidate) => void;
  onSwitchToGps?: () => void;
}

function formatCandidateSubtitle(candidate: CitySearchCandidate): string {
  const parts = [candidate.district, candidate.state].filter(
    (value): value is string => Boolean(value)
  );
  if (parts.length > 0) {
    return parts.join(", ");
  }
  return candidate.displayAddress ?? "India";
}

/**
 * Accessible standalone city-only search combobox producing an intermediate B5 candidate
 * without geocoding or modifying active GPS selections.
 */
export function CitySearchControl({
  searchOptions,
  onCandidateSelect,
  onSwitchToGps,
}: CitySearchControlProps) {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;

  const {
    query,
    status,
    candidates,
    selectedCandidate,
    validationError,
    searchError,
    setQuery,
    selectCandidate,
    clearSearch,
  } = useCitySearch({
    ...searchOptions,
    onCandidateSelected: onCandidateSelect ?? searchOptions?.onCandidateSelected,
  });

  const [dismissedFor, setDismissedFor] = useState<
    CitySearchCandidate[] | null
  >(null);
  const [highlightState, setHighlightState] = useState<{
    forCandidates: CitySearchCandidate[];
    index: number;
  }>({ forCandidates: candidates, index: -1 });

  const showListbox =
    status === "success" && candidates.length > 0 && dismissedFor !== candidates;
  const activeIndex =
    showListbox && highlightState.forCandidates === candidates
      ? highlightState.index
      : -1;
  const activeOptionId =
    showListbox && activeIndex >= 0 && activeIndex < candidates.length
      ? `${listboxId}-option-${candidates[activeIndex].eLoc}`
      : undefined;

  const handleChooseCandidate = (candidate: CitySearchCandidate) => {
    setDismissedFor(null);
    setHighlightState({ forCandidates: [], index: -1 });
    selectCandidate(candidate);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      if (status !== "success" || candidates.length === 0) {
        return;
      }
      event.preventDefault();
      if (!showListbox) {
        setDismissedFor(null);
        setHighlightState({ forCandidates: candidates, index: 0 });
        return;
      }
      setHighlightState({
        forCandidates: candidates,
        index: (activeIndex + 1) % candidates.length,
      });
      return;
    }

    if (event.key === "ArrowUp") {
      if (!showListbox || candidates.length === 0) {
        return;
      }
      event.preventDefault();
      setHighlightState({
        forCandidates: candidates,
        index: activeIndex <= 0 ? candidates.length - 1 : activeIndex - 1,
      });
      return;
    }

    if (event.key === "Enter") {
      if (!showListbox || activeIndex < 0 || activeIndex >= candidates.length) {
        return;
      }
      event.preventDefault();
      handleChooseCandidate(candidates[activeIndex]);
      return;
    }

    if (event.key === "Escape" && showListbox) {
      event.preventDefault();
      setDismissedFor(candidates);
      setHighlightState({ forCandidates: candidates, index: -1 });
    }
  };

  return (
    <section
      className={styles.container}
      aria-labelledby={`${inputId}-heading`}
    >
      <div className={styles.header}>
        <h2 id={`${inputId}-heading`} className={styles.title}>
          Manual City Search
        </h2>
        <p className={styles.subtitle}>
          Search for an Indian city (minimum 2 characters) and choose a suggestion from the list.
        </p>
      </div>

      <div className={styles.comboboxWrapper}>
        <Input
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={showListbox}
          clearAriaLabel="Clear city search"
          error={validationError ?? undefined}
          hint="City-only suggestions within India (2–45 characters)."
          id={inputId}
          label="Search City"
          leadingIcon={<Search size={16} />}
          onChange={(e) => {
            setDismissedFor(null);
            setQuery(e.target.value);
          }}
          onClear={() => {
            setDismissedFor(null);
            setHighlightState({ forCandidates: [], index: -1 });
            clearSearch();
          }}
          onKeyDown={handleKeyDown}
          placeholder="e.g. New Delhi, Mumbai, Bengaluru"
          role="combobox"
          value={query}
        />

        {showListbox && (
          <>
            <p className={styles.liveCount} aria-live="polite">
              {candidates.length}{" "}
              {candidates.length === 1 ? "city found" : "cities found"}. Use Up and Down arrow keys to choose.
            </p>
            <ul
              aria-label="City suggestions"
              className={styles.listbox}
              id={listboxId}
              role="listbox"
            >
              {candidates.map((candidate, index) => {
                const optionId = `${listboxId}-option-${candidate.eLoc}`;
                const isSelected = index === activeIndex;
                return (
                  <li
                    aria-selected={isSelected}
                    className={cn(styles.option, isSelected && styles.optionActive)}
                    id={optionId}
                    key={candidate.eLoc}
                    onClick={() => handleChooseCandidate(candidate)}
                    role="option"
                  >
                    <span className={styles.optionTitle}>
                      {candidate.cityName}
                    </span>
                    <span className={styles.optionMeta}>
                      {formatCandidateSubtitle(candidate)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {status === "loading" ? (
        <StatusNotice
          variant="loading"
          title="Searching Indian cities"
          description="Looking up city suggestions..."
        />
      ) : status === "empty" ? (
        <StatusNotice
          variant="empty"
          title="No matching cities found"
          description="Try another Indian city spelling or switch to GPS."
        />
      ) : status === "error" && searchError ? (
        <StatusNotice
          variant="error"
          title="City search unavailable"
          description={searchError}
        />
      ) : selectedCandidate ? (
        <StatusNotice
          variant="info"
          title={`Selected city: ${selectedCandidate.cityName}`}
          description={`${formatCandidateSubtitle(selectedCandidate)} · Place ID: ${selectedCandidate.eLoc}`}
        />
      ) : null}

      <div className={styles.actions}>
        <Button
          variant="secondary"
          onClick={() => onSwitchToGps?.()}
        >
          Use GPS Instead
        </Button>
      </div>
    </section>
  );
}
