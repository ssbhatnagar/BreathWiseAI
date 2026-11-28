import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LocationOnboardingView } from "@/frontend/components/location/LocationOnboardingView";
import OnboardingHouseholdPage from "@/app/onboarding/household/page";
import OnboardingRoutinePage from "@/app/onboarding/routine/page";
import OnboardingReviewPage from "@/app/onboarding/review/page";
import OnboardingCompletionPage from "@/app/onboarding/completion/page";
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

describe("P1-C Final Provenance Correction: Untouched Defaults Never Become Confirmed", () => {
  beforeEach(() => {
    resetOnboardingDraft();
  });

  it("never confirms preselected defaults when fields are untouched or Passive Continue is used", () => {
    render(<OnboardingHouseholdPage />);
    expect(screen.getByTestId("household-total-badge")).toHaveTextContent(
      "3 MEMBERS SELECTED"
    );

    const session = readOnboardingSession();
    expect(session.touchedFields).toEqual([]);
    expect(session.confirmedFields).toEqual([]);
    expect(buildConfirmedRoutineProfileInput(session)).toEqual({
      skippedSteps: [],
      fieldProvenance: {},
    });
  });

  it("keeps untouched displayed household, home, routine defaults and asthma sensitivity as default_untouched after Review confirmation and clearly labels them", () => {
    render(<OnboardingReviewPage />);

    expect(
      screen.getAllByText(/Default example · Excluded unless edited/i).length
    ).toBeGreaterThanOrEqual(2);

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm displayed summary details/i })
    );

    expect(
      screen.getByRole("button", {
        name: /Reviewed · 0 edited preferences active \(untouched defaults excluded\)/i,
      })
    ).toBeInTheDocument();

    const session = readOnboardingSession();
    // Displayed defaults must remain default_untouched — never promoted to user_confirmed
    expect(session.fieldProvenance.childrenCount).toBe("default_untouched");
    expect(session.fieldProvenance.seniorsCount).toBe("default_untouched");
    expect(session.fieldProvenance.adultsCount).toBe("default_untouched");
    expect(session.fieldProvenance.commuteMode).toBe("default_untouched");
    expect(session.fieldProvenance.departureWindow).toBe("default_untouched");
    expect(session.fieldProvenance.workModality).toBe("default_untouched");

    // Undisplayed defaults remain untouched / unconfirmed
    expect(session.fieldProvenance.sensitivities).toBeUndefined();
    expect(session.fieldProvenance.indoorEmissions).toBeUndefined();
    expect(session.fieldProvenance.outdoorHabit).toBeUndefined();

    // Confirmed list remains empty and recommendation input excludes all defaults
    expect(session.confirmedFields).toEqual([]);
    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.household).toBeUndefined();
    expect(profile.routine).toBeUndefined();
  });

  it("preserves partially modified fields as user_modified across household/routine, labels partial state truthfully, and excludes untouched defaults", () => {
    render(<OnboardingHouseholdPage />);
    fireEvent.click(screen.getByRole("button", { name: /Increase adults count/i }));

    render(<OnboardingRoutinePage />);
    fireEvent.click(screen.getByRole("radio", { name: /Cycling/i }));

    render(<OnboardingReviewPage />);
    expect(
      screen.getAllByText(/Partially edited · Only edited items active/i)
    ).toHaveLength(2);
    expect(screen.getByText(/Edited: 3 adults/i)).toBeInTheDocument();
    expect(screen.getByText(/Edited: Cycling/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm displayed summary details/i })
    );

    // Partial confirmation must list ONLY the edited fields — never imply whole summary was confirmed
    expect(
      screen.getByRole("button", {
        name: /Confirmed: adultsCount, commuteMode · Untouched defaults remain excluded/i,
      })
    ).toBeInTheDocument();

    const session = readOnboardingSession();
    expect(session.fieldProvenance.adultsCount).toBe("user_modified");
    expect(session.fieldProvenance.commuteMode).toBe("user_modified");
    expect(session.fieldProvenance.childrenCount).toBe("default_untouched");
    expect(session.fieldProvenance.sensitivities).toBeUndefined();
    expect(session.fieldProvenance.workModality).toBe("default_untouched");

    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.household).toEqual({ adultsCount: 3 });
    expect(profile.routine).toEqual({ commuteMode: "Cycling" });
  });

  it("keeps previously skipped household step skipped even after clicking Confirm displayed summary details on Review", () => {
    render(<OnboardingHouseholdPage />);
    const skipLink = screen.getByRole("link", { name: /Skip for now/i });
    const stopNav = (event: MouseEvent) => event.preventDefault();
    skipLink.addEventListener("click", stopNav);
    fireEvent.click(skipLink);
    skipLink.removeEventListener("click", stopNav);

    render(<OnboardingReviewPage />);
    expect(screen.getByText(/Skipped during setup/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm displayed summary details/i })
    );

    const session = readOnboardingSession();
    expect(session.skippedSteps).toContain("household");
    expect(session.fieldProvenance.childrenCount).toBe("skipped");
    expect(session.fieldProvenance.sensitivities).toBe("skipped");

    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.household).toBeUndefined();
    expect(profile.skippedSteps).toContain("household");
  });

  it("sends zero untouched defaults to the recommendation API even after Review confirmation", async () => {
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
    // Explicitly modify only commuteMode; leave household/home/asthma untouched
    writeOnboardingDraftPatch({ commuteMode: "Walking" });

    render(<OnboardingReviewPage />);
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm displayed summary details/i })
    );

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
            missingDomains: ["household" as const],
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

    render(<DailyPlanView routineOptions={{ fetchPlanFn }} />);

    await waitFor(() => {
      expect(fetchPlanFn).toHaveBeenCalledTimes(1);
    });

    const sentRequest = capturedPayloads[0] as {
      profile?: {
        household?: unknown;
        routine?: Record<string, unknown>;
      };
    };
    expect(sentRequest.profile?.household).toBeUndefined();
    expect(sentRequest.profile?.routine).toEqual({ commuteMode: "Walking" });
  });

  it("supports confirmReviewedFields preserving user_modified/existing user_confirmed and never calling browser storage", () => {
    const localGet = jest.spyOn(Storage.prototype, "getItem");
    const localSet = jest.spyOn(Storage.prototype, "setItem");

    try {
      writeOnboardingDraftPatch({
        adultsCount: 3,
        commuteMode: "Metro / Rail",
      });
      skipOnboardingStep("home");
      confirmReviewedFields([
        "adultsCount",
        "childrenCount",
        "commuteMode",
      ]);

      const session = readOnboardingSession();
      expect(session.fieldProvenance.adultsCount).toBe("user_modified");
      expect(session.fieldProvenance.commuteMode).toBe("user_modified");
      expect(session.fieldProvenance.childrenCount).toBe("default_untouched");

      const profile = buildConfirmedRoutineProfileInput(session);
      expect(profile.household).toEqual({ adultsCount: 3 });
      expect(profile.routine).toEqual({ commuteMode: "Metro / Rail" });

      writeOnboardingVisualLocation({ city: "Jaipur", state: "Rajasthan" });
      writeOnboardingVisualLocation({ city: "Jaipur", state: "Rajasthan" });
      writeOnboardingVisualLocation(null);
      expect(readOnboardingSession().draft.visualLocation).toBeNull();

      expect(localGet).not.toHaveBeenCalled();
      expect(localSet).not.toHaveBeenCalled();
    } finally {
      localGet.mockRestore();
      localSet.mockRestore();
    }
  });

  it("updates Screen 7 completion primary CTA to /daily-plan while keeping outdoor AQI inspection as secondary CTA", () => {
    render(<OnboardingCompletionPage />);

    expect(
      screen.getByRole("link", { name: /View My Daily Action Plan/i })
    ).toHaveAttribute("href", "/daily-plan");
    expect(
      screen.getByRole("link", { name: /Inspect Live Outdoor AQI/i })
    ).toHaveAttribute("href", "/onboarding/location");
  });

  it("includes sensitivities when it is the only modified household field", () => {
    writeOnboardingDraftPatch({
      sensitivities: ["Pregnancy Care"],
    });

    render(<OnboardingReviewPage />);

    expect(
      screen.getByText(/Partially edited · Only edited items active/i)
    ).toBeInTheDocument();

    expect(
      screen.getByText(/Edited: Sensitivities: Pregnancy Care/i)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Confirm displayed summary details/i,
      })
    );

    const session = readOnboardingSession();
    expect(session.fieldProvenance.sensitivities).toBe("user_modified");

    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.household).toEqual({
      sensitivities: ["Pregnancy Care"],
    });
  });

  it("includes outdoorHabit when it is the only modified routine field", () => {
    writeOnboardingDraftPatch({
      outdoorHabit: "Errands on Foot",
    });

    render(<OnboardingReviewPage />);

    expect(
      screen.getByText(/Partially edited · Only edited items active/i)
    ).toBeInTheDocument();

    expect(
      screen.getByText(/Edited: Errands on Foot/i)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Confirm displayed summary details/i,
      })
    );

    const session = readOnboardingSession();
    expect(session.fieldProvenance.outdoorHabit).toBe("user_modified");

    const profile = buildConfirmedRoutineProfileInput(session);
    expect(profile.routine).toEqual({
      outdoorHabit: "Errands on Foot",
    });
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

    const { unmount } = render(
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

    fireEvent.change(screen.getByRole("combobox", { name: /Search Indian city/i }), {
      target: { value: "Jaipur" },
    });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Jaipur/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("option", { name: /Jaipur/i }));
    await waitFor(() => expect(screen.getByText("118")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    expect(screen.getByRole("link", { name: /Next: Household Profile/i })).toBeVisible();
    unmount();

    // Remount after Back navigation: cached AQI stays visible immediately while refreshing
    let resolveBackFetch!: (v: { ok: true; data: typeof sampleAqi }) => void;
    const backFetch = jest.fn(
      () =>
        new Promise<{ ok: true; data: typeof sampleAqi }>((resolve) => {
          resolveBackFetch = resolve;
        })
    );

    const { unmount: unmountBack } = render(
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

    // Failed city switch preserves prior valid Jaipur selection cleanly
    fireEvent.change(screen.getByRole("combobox", { name: /Search Indian city/i }), {
      target: { value: "Delhi" },
    });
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

    // Switching to another valid city invalidates old AQI & confirmation cleanly
    writeOnboardingLocationContext({
      location: manualDelhi,
      origin: "manual_city_reference",
    });
    expect(readOnboardingSession().latestAirQuality).toBeNull();
    expect(readOnboardingSession().locationConfirmed).toBe(false);

    // GPS flow without city also survives Back remount cleanly
    resetOnboardingDraft();
    const { unmount: unmountGps } = render(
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

    fireEvent.click(screen.getByRole("button", { name: /Use Current GPS Location/i }));
    await waitFor(() =>
      expect(screen.getByText(/STALE READING/i)).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    unmountGps();

    render(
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

  it("FUNC-03 & FUNC-05: distinguishes untouched/partial/full/skipped Home Review states and activates confirmed Home preferences cleanly", () => {
    // 0. Untouched Home defaults on Review
    const { unmount: unmountUntouched } = render(<OnboardingReviewPage />);
    expect(
      screen.getAllByText(/Default example · Excluded unless edited/i).length
    ).toBeGreaterThanOrEqual(3);
    expect(
      screen.getByText(/Apartment \/ High-Rise · Windows usually open · No purifier/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    unmountUntouched();

    // 1. GPS without city metadata -> Review shows GPS active label (not Indian City Fallback)
    writeOnboardingLocationContext({
      location: {
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 25,
      },
      origin: "gps",
      airQuality: null,
      confirmed: true,
    });
    // Single Home edit: purifierStatus
    writeOnboardingDraftPatch({
      purifierStatus: "Yes, active",
      hasAirPurifier: true,
    });

    const { unmount: unmountPartial } = render(<OnboardingReviewPage />);
    expect(
      screen.getByText(/Precise GPS coordinates \(active\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Partially edited · Only edited items active/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Edited: Purifier: Yes, active · Untouched defaults excluded from daily plan/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    unmountPartial();

    // Verify daily-routine payload includes ONLY modified Home fields while untouched indoorEmissions stays excluded
    const partialSession = readOnboardingSession();
    expect(partialSession.fieldProvenance.indoorEmissions).toBeUndefined();
    expect(buildConfirmedRoutineProfileInput(partialSession)).toEqual({
      home: {
        purifierStatus: "Yes, active",
        hasAirPurifier: true,
      },
      skippedSteps: [],
      fieldProvenance: {
        purifierStatus: "user_modified",
        hasAirPurifier: "user_modified",
      },
    });

    // 2. Emissions-only cleared edit ("None selected")
    resetOnboardingDraft();
    writeOnboardingDraftPatch({ indoorEmissions: [] });
    const { unmount: unmountEmissions } = render(<OnboardingReviewPage />);
    expect(
      screen.getByText(/Edited: Emissions: None selected · Untouched defaults excluded from daily plan/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    unmountEmissions();

    // 3. Full 4/4 Home + 4/4 Household (cleared sensitivities) + 4/4 Routine + GPS with city
    resetOnboardingDraft();
    writeOnboardingLocationContext({
      location: {
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 20,
        city: "New Delhi",
        state: "Delhi",
      },
      origin: "gps",
    });
    writeOnboardingDraftPatch({
      childrenCount: 2,
      seniorsCount: 1,
      adultsCount: 2,
      sensitivities: [],
      homeType: "Independent House",
      ventilationPreference: "Sealed during smog",
      purifierStatus: "Yes, active",
      hasAirPurifier: true,
      indoorEmissions: ["Incense / Dhoop"],
      commuteMode: "Walking",
      departureWindow: "Before 8:00 AM",
      workModality: "Remote / Home",
      outdoorHabit: "Mostly Indoors",
    });

    const { unmount: unmountFull } = render(<OnboardingReviewPage />);
    expect(screen.getAllByText(/New Delhi, Delhi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Edited by you · Active in daily plan/i)).toHaveLength(3);
    expect(screen.getByText(/Sensitivities: None selected/i)).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm displayed summary details/i })
    );
    expect(
      screen.getByRole("button", { name: /All displayed preferences confirmed/i })
    ).toBeInTheDocument();

    const fullProfile = buildConfirmedRoutineProfileInput(readOnboardingSession());
    expect(fullProfile.household).toEqual({
      childrenCount: 2,
      seniorsCount: 1,
      adultsCount: 2,
      sensitivities: [],
    });
    expect(fullProfile.home).toEqual({
      homeType: "Independent House",
      ventilationPreference: "Sealed during smog",
      purifierStatus: "Yes, active",
      hasAirPurifier: true,
      indoorEmissions: ["Incense / Dhoop"],
    });
    expect(fullProfile.routine).toEqual({
      commuteMode: "Walking",
      departureWindow: "Before 8:00 AM",
      workModality: "Remote / Home",
      outdoorHabit: "Mostly Indoors",
    });
    unmountFull();

    // 4. Skipped home & routine steps on Review + store edge helpers
    skipOnboardingStep("home");
    skipOnboardingStep("routine");
    const { unmount: unmountSkipped } = render(<OnboardingReviewPage />);
    expect(screen.getAllByText(/Skipped · Excluded from daily plan/i)).toHaveLength(2);
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    unmountSkipped();
    confirmReviewedFields(["commuteMode"]);
    writeOnboardingVisualLocation({ city: "Jaipur" });
    writeOnboardingVisualLocation({ city: "Mumbai", state: "Maharashtra", country: "India" });
    writeOnboardingLocationContext({ location: null, origin: null });
    expect(readOnboardingSession().selectedLocation).toBeNull();
  });

  it("UX-01: always displays current selected values including untouched defaults while keeping edited, confirmed, untouched, and skipped provenance separate", () => {
    // 1. Completely untouched defaults must display all 4 fields per section (including sensitivities, indoorEmissions, outdoorHabit)
    const { unmount: unmountUntouched } = render(<OnboardingReviewPage />);
    expect(
      screen.getByText(/Sensitivities: Asthma \/ Sensitive Airways/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Emissions: Gas \/ Open Flame Cooking/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Private Car \/ Cab · 8:00 – 10:00 AM · Hybrid · Morning \/ Evening Exercise/i
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C|provenance)\b/i)).not.toBeInTheDocument();
    unmountUntouched();

    // 2. Partial edit on Routine (commuteMode -> Cycling) retains untouched Morning / Evening Exercise visible as an inactive default
    writeOnboardingDraftPatch({ commuteMode: "Cycling" });
    const { unmount: unmountPartial } = render(<OnboardingReviewPage />);
    expect(
      screen.getByText(/Edited: Cycling · Untouched defaults excluded from daily plan/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Untouched defaults \(not active\): 8:00 – 10:00 AM · Hybrid · Morning \/ Evening Exercise/i
      )
    ).toBeInTheDocument();

    // Confirming Review marks confirmed section truthfully while untouched defaults stay excluded and unconfirmed
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm displayed summary details/i })
    );
    expect(
      screen.getByText(/Partially edited · Only edited items active · Review confirmed/i)
    ).toBeInTheDocument();
    expect(readOnboardingSession().confirmedFields).toEqual(["commuteMode"]);
    expect(readOnboardingSession().fieldProvenance.outdoorHabit).toBeUndefined();
    expect(
      buildConfirmedRoutineProfileInput(readOnboardingSession()).routine
    ).toEqual({ commuteMode: "Cycling" });
    unmountPartial();

    // 3. Modifying outdoorHabit -> Errands on Foot replaces Morning / Evening Exercise on Review
    resetOnboardingDraft();
    writeOnboardingDraftPatch({ outdoorHabit: "Errands on Foot" });
    const { unmount: unmountHabit } = render(<OnboardingReviewPage />);
    expect(
      screen.getByText(/Edited: Errands on Foot · Untouched defaults excluded from daily plan/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Untouched defaults \(not active\): Private Car \/ Cab · 8:00 – 10:00 AM · Hybrid/i
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Morning \/ Evening Exercise/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C|provenance)\b/i)).not.toBeInTheDocument();
    unmountHabit();
  });
});
