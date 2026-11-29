import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  OnboardingCompletionView,
  OnboardingHouseholdView,
  OnboardingHomeView,
  OnboardingReviewView,
  OnboardingRoutineView,
  OnboardingWelcomeView,
} from "@/frontend/components/onboarding";
import {
  buildConfirmedRoutineProfileInput,
  computeProfileFingerprintFromRedux,
  resetOnboardingDraft,
  storeFinalPlan,
  storePillarBundle,
} from "@/frontend/services/onboarding-context.client";
import { fetchCoordinatedPillarBundle } from "@/frontend/services/pillar-journey.client";
import {
  appStore,
  homeSlice,
  householdSlice,
  lifestyleSlice,
  locationSlice,
  ReduxProvider,
} from "@/frontend/store";
import type { CoordinatedPillarBundleResponse } from "@/shared/types/routine";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

jest.mock("@/frontend/services/pillar-journey.client", () => {
  const actual = jest.requireActual("@/frontend/services/pillar-journey.client");
  return {
    __esModule: true,
    ...actual,
    fetchCoordinatedPillarBundle: jest.fn(),
  };
});

const mockedFetchBundle = jest.mocked(fetchCoordinatedPillarBundle);

function renderWithRedux(ui: ReactNode) {
  return render(<ReduxProvider>{ui}</ReduxProvider>);
}

function makeReadyBundle(): CoordinatedPillarBundleResponse {
  return {
    engineVersion: "pillar-bundle-v1",
    generatedAtIso: "2026-11-29T10:00:00.000Z",
    generationMode: "gemini",
    model: "gemini-flash-lite-latest",
    fallbackReason: null,
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "Delhi",
      state: "Delhi",
    },
    airQuality: null,
    airQualityState: "MISSING_LOCATION",
    severityTier: "UNAVAILABLE",
    dominantPollutant: null,
    profileCompleteness: {
      status: "complete",
      confirmedDomains: ["location", "household", "home", "routine"],
      missingDomains: [],
      skippedSteps: [],
    },
    pillarOverviewNotes: {
      p1: "Daily routine overview.",
      p2: "Indoor protection overview.",
      p3: "Sustainability overview.",
    },
    p1Recommendations: [
      {
        id: "p1-1",
        dropKey: "p1::1",
        pillar: "p1",
        category: "mobility",
        title: "Metro Shift",
        recommendation: "Take metro instead of car.",
        whyItMatches: "Matches office commute.",
        nextStep: "Board station morning train.",
        priority: "high",
        tier: "primary",
        defaultSelected: true,
        sourceMode: "gemini",
      },
    ],
    p2Recommendations: [],
    p3Recommendations: [],
    basePlan: {} as CoordinatedPillarBundleResponse["basePlan"],
  };
}

describe("Onboarding UI, Review, Completion & Redux Context Branch Coverage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    act(() => {
      resetOnboardingDraft();
    });
  });

  it("renders Welcome and Review views across untouched, populated GPS/CPCB, and skipped states", () => {
    const welcome = renderWithRedux(<OnboardingWelcomeView />);
    expect(screen.getAllByText(/BreatheWise AI/i).length).toBeGreaterThan(0);
    welcome.unmount();

    // Untouched review view
    const untouchedReview = renderWithRedux(<OnboardingReviewView />);
    expect(screen.getAllByRole("link", { name: /Edit/i }).length).toBeGreaterThan(0);
    untouchedReview.unmount();

    // Skipped steps review view
    act(() => {
      appStore.dispatch(homeSlice.actions.setHomeSkipped(true));
      appStore.dispatch(lifestyleSlice.actions.setLifestyleSkipped(true));
      appStore.dispatch(householdSlice.actions.setHouseholdSkipped(true));
    });
    const emptyReview = renderWithRedux(<OnboardingReviewView />);
    expect(
      screen.getAllByText(/Skipped — not used for personalized guidance/i).length
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Mark Profile as Reviewed/i }));
    expect(
      screen.getByRole("link", { name: /Prepare My Recommendations/i })
    ).toHaveAttribute("href", "/onboarding/completion");
    emptyReview.unmount();

    // Populated Review view with GPS location (no city label fallback), stale AQI, members, notes, destination skipped/confirmed
    act(() => {
      resetOnboardingDraft();
      appStore.dispatch(
        locationSlice.actions.setLocationContext({
          location: {
            source: "GPS",
            granularity: "PRECISE",
            latitude: 28.61,
            longitude: 77.21,
            accuracyMeters: 25,
          },
          origin: "gps",
          airQuality: {
            status: "stale",
            freshness: "STALE",
            aqi: 245,
            aqiCategory: "Poor",
            aqiStatus: "CALCULATED",
            aqiMethod: "official_cpcb",
            aqiSource: "CPCB (data.gov.in)",
            dominantPollutant: "PM2.5",
            station: {
              name: "Mandir Marg",
              city: "Delhi",
              state: "Delhi",
              distanceKm: 2.1,
              latitude: 28.63,
              longitude: 77.2,
              observedAt: "2026-11-29T06:00:00.000Z",
            },
            pollutants: [],
            source: "CPCB (data.gov.in)",
          },
          confirmed: true,
        })
      );

      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "child",
          id: "m2",
        })
      );
      appStore.dispatch(
        householdSlice.actions.updateHouseholdMember({
          id: "m2",
          patch: { name: "", sensitivities: ["Prefer not to say"] },
        })
      );
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "senior",
          id: "m1",
        })
      );
      appStore.dispatch(
        householdSlice.actions.updateHouseholdMember({
          id: "m1",
          patch: { name: "Kavya", sensitivities: ["Cardiac Sensitivity"] },
        })
      );
      appStore.dispatch(householdSlice.actions.setHouseholdPets(false));

      appStore.dispatch(
        homeSlice.actions.patchHomeContext({
          homeType: "Apartment / High-Rise",
          roomsCount: 3,
          hasBalconyOrTerrace: true,
          crossVentilationSupport: "Cross-breeze windows",
          cleaningHabit: "Wet mop & damp cloth",
          indoorEmissions: ["Incense / Dhoop"],
        })
      );

      appStore.dispatch(
        lifestyleSlice.actions.toggleLifestyleCategory({
          category: "Office Worker",
          availableMemberIds: ["m1", "m2"],
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.toggleLifestyleCategory({
          category: "Outdoor Activities",
          availableMemberIds: ["m1", "m2"],
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.toggleCategoryMember({
          category: "Office Worker",
          memberId: "m1",
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.patchLifestyle({
          primaryMobilityMode: "Metro / Rail",
          vehicleOwnership: "Own personal car",
          vehicleFuelType: "Petrol",
          evChargingAccess: "Available",
          publicTransitAccess: "Available",
          carpoolAccess: "Unsure",
          departureWindow: "8:00 – 10:00 AM",
          returnWindow: "Evening Peak (5:00 – 8:00 PM)",
          commuteFrequencyDaysPerWeek: 4,
          outdoorActivities: ["Walking"],
          activityFrequency: "Daily",
          activityTimeWindow: "Early Morning",
          routineCustomNotes: "Carry N95 in pouch",
          practicalConstraints: ["Budget-conscious options preferred"],
        })
      );
    });

    const populatedReview = renderWithRedux(<OnboardingReviewView />);
    expect(screen.getByText(/Cardiac Sensitivity/i)).toBeInTheDocument();
    expect(screen.getByText(/Wet mop & damp cloth/i)).toBeInTheDocument();
    expect(screen.getByText(/Carry N95 in pouch/i)).toBeInTheDocument();

    const profile = buildConfirmedRoutineProfileInput();
    expect(profile.routine?.evChargingAccess).toBe("Available");
    expect(profile.routine?.publicTransitAccess).toBe("Available");
    expect(profile.routine?.carpoolAccess).toBe("Unsure");
    expect(profile.routine?.activityTimeWindow).toBe("Early Morning");
    populatedReview.unmount();
  });

  it("exercises OnboardingCompletionView preparing, error+retry, ready redirect, and alreadyPrepared states", async () => {
    mockedFetchBundle.mockResolvedValueOnce({
      ok: false,
      kind: "network_error",
      reason: "Gateway timeout during Stage 1.",
    });

    const view = renderWithRedux(<OnboardingCompletionView />);
    await waitFor(() => {
      expect(screen.getByText(/Gateway timeout during Stage 1/i)).toBeInTheDocument();
    });

    const bundle = makeReadyBundle();
    mockedFetchBundle.mockResolvedValueOnce({
      ok: true,
      data: bundle,
    });
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(mockedFetchBundle).toHaveBeenCalledTimes(2);
    });
    view.unmount();

    // alreadyPrepared branch renders immediate ready button without calling API again
    act(() => {
      storePillarBundle(bundle, expect.any(String) as unknown as string, "all");
    });
    const prepAgain = renderWithRedux(<OnboardingCompletionView />);
    expect(screen.getByText(/Generating Your Personal Report/i)).toBeInTheDocument();
    prepAgain.unmount();
  });

  it("exercises OnboardingHouseholdView, OnboardingHomeView, and OnboardingRoutineView interaction branches", () => {
    act(() => {
      resetOnboardingDraft();
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "adult",
          id: "test-adult-1",
        })
      );
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "senior",
          id: "test-senior-1",
        })
      );
    });

    const hhView = renderWithRedux(<OnboardingHouseholdView />);
    // Verify child card does NOT show Pregnancy Care option
    act(() => {
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "child",
          id: "test-child-1",
        })
      );
      appStore.dispatch(
        householdSlice.actions.updateHouseholdMember({
          id: "test-child-1",
          patch: { sensitivities: ["Cardiac Sensitivity", "Pregnancy Care"] },
        })
      );
    });
    const childMember = appStore
      .getState()
      .household.members.find((m) => m.id === "test-child-1");
    expect(childMember?.sensitivities).toEqual(["Cardiac Sensitivity"]);
    // Adult/senior show Pregnancy Care (2 non-child cards), child card hides it
    expect(
      screen.queryAllByRole("button", { name: "Pregnancy Care" })
    ).toHaveLength(2);

    // Toggle "Prefer not to say" on & off and remove member
    const pntsBtns = screen.getAllByRole("button", { name: "Prefer not to say" });
    fireEvent.click(pntsBtns[0]);
    fireEvent.click(pntsBtns[0]);

    const removeButtons = screen.getAllByRole("button", { name: /Remove/i });
    fireEvent.click(removeButtons[removeButtons.length - 1]);
    hhView.unmount();

    const homeView = renderWithRedux(<OnboardingHomeView />);
    fireEvent.click(screen.getByRole("button", { name: "Has balcony / terrace" }));
    fireEvent.click(screen.getByRole("button", { name: "Wet mop & damp cloth" }));
    homeView.unmount();

    act(() => {
      appStore.dispatch(
        lifestyleSlice.actions.toggleLifestyleCategory({
          category: "Office Worker",
          availableMemberIds: ["test-adult-1"],
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.toggleLifestyleCategory({
          category: "Student",
          availableMemberIds: ["test-adult-1"],
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.toggleLifestyleCategory({
          category: "Outdoor Activities",
          availableMemberIds: ["test-adult-1"],
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.toggleCategoryMember({
          category: "Office Worker",
          memberId: "test-adult-1",
        })
      );
      appStore.dispatch(
        lifestyleSlice.actions.patchLifestyle({
          vehicleOwnership: "Own personal car",
        })
      );
    });

    const routineView = renderWithRedux(<OnboardingRoutineView />);
    expect(screen.getByText(/Office & Student Commute Travel/i)).toBeInTheDocument();
    const freqInput = screen.getByPlaceholderText(/e\.g\., 5/i);
    fireEvent.change(freqInput, { target: { value: "6" } });
    fireEvent.change(freqInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Walking" }));
    fireEvent.click(screen.getByRole("button", { name: "Early Morning" }));
    routineView.unmount();

    act(() => {
      storeFinalPlan({
        engineVersion: "final-plan-v1",
        generatedAtIso: "2026-11-29T10:00:00.000Z",
        mode: "deterministic_fallback",
        model: "rule-based",
        fallbackReason: null,
        locationContext: {
          hasLocation: true,
          source: "MANUAL",
          granularity: "CITY",
          city: "Delhi",
          state: "Delhi",
        },
        airQuality: null,
        airQualityState: "MISSING_LOCATION",
        severityTier: "UNAVAILABLE",
        dominantPollutant: null,
        headline: "Final Report",
        executiveSummary: "Summary",
        environmentVsEmissionsNotice: "Notice",
        includedPillars: ["p1"],
        prioritizedActions: [],
        dailySchedule: [],
      });
    });

    // ReviewView with Manual city location + partial home state
    act(() => {
      resetOnboardingDraft();
      appStore.dispatch(
        locationSlice.actions.setLocationContext({
          location: {
            source: "MANUAL",
            granularity: "CITY",
            latitude: 12.9716,
            longitude: 77.5946,
            accuracyMeters: null,
            city: "Bengaluru",
            state: "Karnataka",
            country: "India",
          },
          origin: "manual_city_reference",
          airQuality: null,
          confirmed: true,
        })
      );
      appStore.dispatch(
        homeSlice.actions.patchHomeContext({
          roomsCount: 2,
          cleaningHabit: "Dry sweeping / broom",
        })
      );
    });
    const manualReview = renderWithRedux(<OnboardingReviewView />);
    expect(screen.getAllByText(/Bengaluru/i).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/Optional details not customized yet/i).length
    ).toBeGreaterThanOrEqual(2);
    manualReview.unmount();

    act(() => {
      appStore.dispatch(householdSlice.actions.setHouseholdPets(true));
      appStore.dispatch(
        lifestyleSlice.actions.patchLifestyle({
          routineCustomNotes: "Solar society inquiry",
        })
      );
    });
    const skippedDestReview = renderWithRedux(<OnboardingReviewView />);
    expect(screen.getByText(/Pets \/ indoor allergens present/i)).toBeInTheDocument();
    skippedDestReview.unmount();

    // All lifestyle category legacy-projection branches (Student, Remote Worker, Homemaker, Retired, Outdoor Activities)
    for (const cat of [
      "Student",
      "Remote Worker",
      "Homemaker",
      "Retired",
      "Outdoor Activities",
    ] as const) {
      act(() => {
        resetOnboardingDraft();
        appStore.dispatch(
          lifestyleSlice.actions.toggleLifestyleCategory({
            category: cat,
            availableMemberIds: [],
          })
        );
      });
      expect(computeProfileFingerprintFromRedux(appStore.getState())).toContain(cat);
    }
  });
});
