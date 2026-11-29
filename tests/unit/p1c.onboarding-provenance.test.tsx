import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import OnboardingHouseholdPage from "@/app/onboarding/household/page";
import OnboardingHomePage from "@/app/onboarding/home/page";
import OnboardingRoutinePage from "@/app/onboarding/routine/page";
import { LocationOnboardingView } from "@/frontend/components/location/LocationOnboardingView";
import { OnboardingReviewView } from "@/frontend/components/onboarding";
import { DailyPlanView } from "@/frontend/components/routine";
import {
  buildConfirmedRoutineProfileInput,
  confirmReviewedFields,
  readOnboardingSession,
  resetOnboardingDraft,
  skipOnboardingStep,
  writeOnboardingDraftPatch,
  writeOnboardingLocationContext,
  writeOnboardingVisualLocation,
} from "@/frontend/services/onboarding-context.client";
import {
  appStore,
  householdSlice,
  lifestyleSlice,
  ReduxProvider,
} from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function renderWithRedux(ui: ReactNode) {
  return render(<ReduxProvider>{ui}</ReduxProvider>);
}

describe("P1-C Final Provenance Correction: Untouched Defaults Never Become Confirmed", () => {
  beforeEach(() => {
    resetOnboardingDraft();
    mockPush.mockReset();
  });

  it("never confirms untouched defaults when household/home/routine have zero edits", () => {
    const session = readOnboardingSession();
    expect(session.confirmedFields).toEqual([]);
    expect(session.fieldProvenance).toEqual({});

    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.household).toBeUndefined();
    expect(profile.home).toBeUndefined();
    expect(profile.routine).toBeUndefined();
    expect(profile.skippedSteps).toEqual([]);
  });

  it("tracks individual household member creation and skips household cleanly without inventing counts", () => {
    const { unmount } = renderWithRedux(<OnboardingHouseholdPage />);
    fireEvent.click(screen.getByRole("button", { name: /\+ Add Adult/i }));
    fireEvent.click(screen.getByRole("button", { name: /\+ Add Child/i }));

    const modifiedProfile = buildConfirmedRoutineProfileInput(
      readOnboardingSession()
    );
    expect(modifiedProfile.household?.adultsCount).toBe(1);
    expect(modifiedProfile.household?.childrenCount).toBe(1);

    const skipLink = screen.getByRole("link", { name: /Skip for now/i });
    const stopNav = (event: MouseEvent) => event.preventDefault();
    skipLink.addEventListener("click", stopNav);
    fireEvent.click(skipLink);
    skipLink.removeEventListener("click", stopNav);
    unmount();

    const skippedSession = readOnboardingSession();
    expect(skippedSession.skippedSteps).toContain("household");
    expect(
      buildConfirmedRoutineProfileInput(skippedSession).household
    ).toBeUndefined();
  });

  it("tracks partial Home edits and skips home cleanly when Skip for now is clicked", () => {
    const { unmount } = renderWithRedux(<OnboardingHomePage />);
    fireEvent.click(
      screen.getByRole("radio", { name: /Independent House/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /Incense \/ Dhoop/i }));

    const partialHome = buildConfirmedRoutineProfileInput(
      readOnboardingSession()
    );
    expect(partialHome.home).toEqual({
      homeType: "Independent House",
      indoorEmissions: ["Incense / Dhoop"],
    });
    expect(partialHome.home?.ventilationPreference).toBeUndefined();

    const skipLink = screen.getByRole("link", { name: /Skip for now/i });
    const stopNav = (event: MouseEvent) => event.preventDefault();
    skipLink.addEventListener("click", stopNav);
    fireEvent.click(skipLink);
    skipLink.removeEventListener("click", stopNav);
    unmount();

    expect(readOnboardingSession().skippedSteps).toContain("home");
    expect(
      buildConfirmedRoutineProfileInput(readOnboardingSession()).home
    ).toBeUndefined();
  });

  it("tracks partial Routine edits and sends zero untouched defaults to the recommendation API", async () => {
    writeOnboardingLocationContext({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 26.9124,
        longitude: 75.7873,
        accuracyMeters: null,
        city: "Jaipur",
        state: "Rajasthan",
        country: "India",
      },
      origin: "manual_city_reference",
      airQuality: null,
    });

    const { unmount } = renderWithRedux(<OnboardingRoutinePage />);
    fireEvent.click(screen.getByRole("button", { name: /^Office Worker/i }));
    fireEvent.click(screen.getByRole("radio", { name: /^Cycling/i }));
    unmount();

    const capturedPayloads: unknown[] = [];
    const fetchPlanFn = jest.fn(async (req) => {
      capturedPayloads.push(req);
      return {
        ok: true as const,
        data: {
          engineVersion: "p1c-deterministic-v1" as const,
          generatedAtIso: "2026-11-27T19:00:00.000Z",
          locationContext: {
            hasLocation: true,
            source: "MANUAL" as const,
            granularity: "CITY" as const,
            city: "Jaipur",
            state: "Rajasthan",
          },
          airQuality: null,
          airQualityState: "UNAVAILABLE" as const,
          severityTier: "UNAVAILABLE" as const,
          dominantPollutant: null,
          profileCompleteness: {
            status: "partial" as const,
            confirmedDomains: ["location" as const, "routine" as const],
            missingDomains: ["household" as const, "home" as const],
            skippedSteps: [],
          },
          dailyPlan: {
            summaryHeadline: "Daily plan",
            nonMedicalDisclaimer: "Non-medical guidance",
            slots: [],
          },
          contextualRecommendations: [],
        },
      };
    });

    renderWithRedux(<DailyPlanView routineOptions={{ fetchPlanFn }} />);

    await waitFor(() => {
      expect(fetchPlanFn).toHaveBeenCalledTimes(1);
    });

    const sentRequest = capturedPayloads[0] as {
      profile?: {
        household?: unknown;
        home?: unknown;
        routine?: Record<string, unknown>;
      };
    };
    expect(sentRequest.profile?.household).toBeUndefined();
    expect(sentRequest.profile?.home).toBeUndefined();
    expect(sentRequest.profile?.routine?.commuteMode).toBe("Cycling");
    expect(sentRequest.profile?.routine?.departureWindow).toBeUndefined();
  });

  it("supports confirmReviewedFields without promoting unedited defaults and keeps visual store clean", () => {
    appStore.dispatch(
      householdSlice.actions.addHouseholdMemberTop({
        ageGroup: "adult",
        id: "m-1",
      })
    );
    appStore.dispatch(
      householdSlice.actions.addHouseholdMemberTop({
        ageGroup: "adult",
        id: "m-2",
      })
    );
    appStore.dispatch(
      lifestyleSlice.actions.toggleLifestyleCategory({
        category: "Office Worker",
        availableMemberIds: ["m-1", "m-2"],
      })
    );
    writeOnboardingDraftPatch({
      commuteMode: "Metro / Rail",
    });
    skipOnboardingStep("home");
    confirmReviewedFields(["adultsCount", "childrenCount", "commuteMode"]);

    const session = readOnboardingSession();
    expect(session.fieldProvenance.commuteMode).toBe("user_modified");
    expect(session.fieldProvenance.sensitivities).toBeUndefined();

    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.household?.adultsCount).toBe(2);
    expect(profile.household?.childrenCount).toBe(0);
    expect(profile.household?.sensitivities).toBeUndefined();
    expect(profile.routine?.commuteMode).toBe("Metro / Rail");

    writeOnboardingVisualLocation({ city: "Jaipur", state: "Rajasthan" });
    writeOnboardingVisualLocation({ city: "Jaipur", state: "Rajasthan" });
    writeOnboardingVisualLocation(null);
    expect(readOnboardingSession().draft.visualLocation).toBeNull();
  });

  it("FUNC-02: retains manual and GPS location, cached AQI state, confirmation banner, and Continue/Next link across unmount/remount and safely handles switching/failure", async () => {
    const manualJaipur = {
      source: "MANUAL" as const,
      granularity: "CITY" as const,
      latitude: 26.9124,
      longitude: 75.7873,
      accuracyMeters: null,
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    };
    const manualDelhi = {
      source: "MANUAL" as const,
      granularity: "CITY" as const,
      latitude: 28.6139,
      longitude: 77.209,
      accuracyMeters: null,
      city: "Delhi",
      state: "Delhi",
      country: "India",
    };
    const sampleAqi = {
      status: "fresh" as const,
      freshness: "FRESH" as const,
      aqi: 118,
      aqiCategory: "Moderately Polluted",
      aqiStatus: "OFFICIAL" as const,
      aqiMethod: "official_cpcb" as const,
      dominantPollutant: "PM10" as const,
      station: {
        name: "Adarsh Nagar, Jaipur - RSPCB",
        city: "Jaipur",
        state: "Rajasthan",
        distanceKm: 1.67,
        latitude: 26.9,
        longitude: 75.81,
        observedAt: "2026-11-28T06:00:00.000Z",
      },
      pollutants: [],
      source: "CPCB (data.gov.in)" as const,
    };

    const { unmount } = renderWithRedux(
      <LocationOnboardingView
        syncSession
        locationOptions={{
          searchCitiesFn: async () => ({
            status: "ok",
            candidates: [
              {
                eLoc: "JP1001",
                cityName: "Jaipur",
                state: "Rajasthan",
                district: "Jaipur",
                displayAddress: "Jaipur, Rajasthan",
                source: "manual",
              },
            ],
          }),
          resolveManualCityFn: async () => ({
            ok: true,
            location: manualJaipur,
            data: {
              source: "manual",
              granularity: "city_reference_point",
              accuracy: null,
              eLoc: "JP1001",
              city: "Jaipur",
              state: "Rajasthan",
              district: "Jaipur",
              country: "India",
              coordinates: { latitude: 26.9124, longitude: 75.7873 },
              location: manualJaipur,
              attribution: "GeoNames",
            },
          }),
          debounceMs: 0,
        }}
        airQualityOptions={{
          fetchAqiFn: async () => ({ ok: true, data: sampleAqi }),
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.change(
      screen.getByRole("combobox", { name: /Search Indian city/i }),
      { target: { value: "Jaipur" } }
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Jaipur/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("option", { name: /Jaipur/i }));
    await waitFor(() => expect(screen.getByText("118")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    expect(
      screen.getByRole("link", { name: /Next: Household Profile/i })
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Next: Household Profile/i })
    ).toHaveAttribute("href", ROUTES.ONBOARDING_HOUSEHOLD);
    unmount();

    let resolveBackFetch!: (v: { ok: true; data: typeof sampleAqi }) => void;
    const backFetch = jest.fn(
      () =>
        new Promise<{ ok: true; data: typeof sampleAqi }>((resolve) => {
          resolveBackFetch = resolve;
        })
    );

    const { unmount: unmountBack } = renderWithRedux(
      <LocationOnboardingView
        syncSession
        locationOptions={{
          searchCitiesFn: async () => ({
            status: "ok",
            candidates: [
              {
                eLoc: "DL1001",
                cityName: "Delhi",
                state: "Delhi",
                district: "New Delhi",
                displayAddress: "Delhi, Delhi",
                source: "manual",
              },
            ],
          }),
          resolveManualCityFn: async () => ({
            ok: false,
            reason: "GeoNames timeout",
          }),
          debounceMs: 0,
        }}
        airQualityOptions={{
          fetchAqiFn: backFetch,
          autoRefreshEnabled: false,
        }}
      />
    );

    expect(screen.getByTestId("active-location-summary")).toHaveTextContent(
      /Jaipur, Rajasthan/i
    );
    expect(screen.getByText("118")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Continue$/i })).toBeEnabled();
    expect(
      screen.getByRole("link", { name: /Next: Household Profile/i })
    ).toBeVisible();

    resolveBackFetch({ ok: true, data: sampleAqi });
    await waitFor(() => expect(screen.getByText("118")).toBeInTheDocument());

    fireEvent.change(
      screen.getByRole("combobox", { name: /Search Indian city/i }),
      { target: { value: "Delhi" } }
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Delhi/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("option", { name: /Delhi/i }));
    await waitFor(() =>
      expect(screen.getByText("GeoNames timeout")).toBeInTheDocument()
    );
    expect(screen.getByTestId("active-location-summary")).toHaveTextContent(
      /Jaipur, Rajasthan/i
    );
    unmountBack();

    writeOnboardingLocationContext({
      location: manualDelhi,
      origin: "manual_city_reference",
    });
    expect(readOnboardingSession().latestAirQuality).toBeNull();
    expect(readOnboardingSession().locationConfirmed).toBe(false);

    resetOnboardingDraft();
    const { unmount: unmountGps } = renderWithRedux(
      <LocationOnboardingView
        syncSession
        locationOptions={{
          acquireGpsFn: async () => ({
            ok: true,
            location: {
              source: "GPS",
              granularity: "PRECISE",
              latitude: 28.6139,
              longitude: 77.209,
              accuracyMeters: 25,
            },
          }),
          enrichGpsFn: async (loc) => ({
            location: loc,
            resolutionStatus: "unavailable",
            metadata: null,
          }),
        }}
        airQualityOptions={{
          fetchAqiFn: async () => ({
            ok: true,
            data: { ...sampleAqi, status: "stale", freshness: "STALE" },
          }),
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Use Current GPS Location/i })
    );
    await waitFor(() =>
      expect(screen.getByText(/STALE READING/i)).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    unmountGps();

    renderWithRedux(
      <LocationOnboardingView
        syncSession
        locationOptions={{}}
        airQualityOptions={{
          fetchAqiFn: async () => ({
            ok: false,
            kind: "network_error",
            reason: "Offline after Back",
          }),
          autoRefreshEnabled: false,
        }}
      />
    );

    expect(screen.getByTestId("active-location-summary")).toHaveTextContent(
      /Device GPS Location/i
    );
    expect(screen.getByRole("button", { name: /^Continue$/i })).toBeEnabled();
    expect(
      screen.getByRole("link", { name: /Next: Household Profile/i })
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.getByText("Offline after Back")).toBeInTheDocument()
    );
  });

  it("FUNC-03 & UX-01: distinguishes untouched/partial/skipped ReviewView provenance without internal tokens", () => {
    const { unmount: unmountUntouched } = renderWithRedux(
      <OnboardingReviewView />
    );
    expect(
      screen.getAllByText(/Optional details not customized yet/i).length
    ).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C|provenance)\b/i)).not.toBeInTheDocument();
    unmountUntouched();

    writeOnboardingDraftPatch({
      ventilationPreference: "Sealed during smog",
      indoorEmissions: [],
    });
    const { unmount: unmountEmissions } = renderWithRedux(
      <OnboardingReviewView />
    );
    expect(screen.getByText(/Sealed during smog/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Emissions: None selected/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    unmountEmissions();

    skipOnboardingStep("home");
    skipOnboardingStep("routine");
    const { unmount: unmountSkipped } = renderWithRedux(
      <OnboardingReviewView />
    );
    expect(screen.getAllByText(/Skipped/i).length).toBeGreaterThanOrEqual(2);
    unmountSkipped();
  });
});
