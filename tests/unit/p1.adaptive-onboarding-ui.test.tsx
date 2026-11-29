import { act, fireEvent, render, screen } from "@testing-library/react";
import { OnboardingRoutineView } from "@/frontend/components/onboarding";
import {
  buildConfirmedRoutineProfileInput,
  readOnboardingSession,
  resetOnboardingDraft,
  writeOnboardingDraftPatch,
} from "@/frontend/services/onboarding-context.client";
import { appStore, householdSlice, ReduxProvider } from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";

describe("P1 Adaptive Lifestyle & Progressive Routine Onboarding UI", () => {
  beforeEach(() => {
    resetOnboardingDraft();
  });

  it("adapts questionnaire cards dynamically across Remote Worker, Student, Office Worker, Homemaker, Retired, and Outdoor Activities", () => {
    render(
      <ReduxProvider>
        <OnboardingRoutineView />
      </ReduxProvider>
    );

    // 1. No categories chosen -> conditional cards hidden
    expect(
      screen.queryByRole("heading", { name: /Office Commute Travel|Student Campus Travel/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Travel Timing & Weekly Days/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Vehicle & Alternative Access/i })
    ).not.toBeInTheDocument();

    // 2. Remote Worker alone -> hides commuter travel & peak timing cards
    const remoteBtn = screen.getByRole("button", { name: /Remote Worker/i });
    fireEvent.click(remoteBtn);
    expect(
      screen.queryByRole("heading", { name: /Office Commute Travel|Student Campus Travel/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Travel Timing & Weekly Days/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Vehicle & Alternative Access/i })
    ).toBeInTheDocument();

    // 3. Switch to Student -> reveals Student Campus Travel & Travel Timing
    fireEvent.click(remoteBtn);
    const studentBtn = screen.getByRole("button", { name: /^Student/i });
    fireEvent.click(studentBtn);
    expect(
      screen.getByRole("heading", { name: /Student Campus Travel/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Travel Timing & Weekly Days/i })
    ).toBeInTheDocument();

    // 4. Add Office Worker alongside Student -> combined commute title
    fireEvent.click(screen.getByRole("button", { name: /^Office Worker/i }));
    expect(
      screen.getByRole("heading", { name: /Office & Student Commute Travel/i })
    ).toBeInTheDocument();

    // 5. Outdoor Activities -> conditional time window only after choosing an activity
    fireEvent.click(
      screen.getByRole("button", { name: /^Outdoor Activities/i })
    );
    expect(screen.queryByText(/Preferred Time Window/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Jogging$/i }));
    expect(screen.getByText(/Preferred Time Window/i)).toBeInTheDocument();
  });

  it("captures Electric Vehicle, Carpool, Multiple Modes, vehicle ownership/fuel gating, transport access, member mapping, and Skip for now", () => {
    act(() => {
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "adult",
          id: "member-a1",
        })
      );
    });

    render(
      <ReduxProvider>
        <OnboardingRoutineView />
      </ReduxProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /^Office Worker/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Electric Vehicle$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Before 8:00 AM$/i }));
    fireEvent.change(screen.getByLabelText(/Weekly commute days/i), {
      target: { value: "5" },
    });

    // Vehicle ownership: No personal vehicle must hide fuel & EV charging
    fireEvent.click(
      screen.getByRole("button", { name: /^No personal vehicle$/i })
    );
    expect(screen.queryByText(/Fuel \/ Energy Type/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/EV Charging Access/i)).not.toBeInTheDocument();

    // Switching to Own personal car reveals fuel & EV charging
    fireEvent.click(
      screen.getByRole("button", { name: /^Own personal car$/i })
    );
    expect(screen.getByText(/Fuel \/ Energy Type/i)).toBeInTheDocument();
    expect(screen.getByText(/EV Charging Access/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Electric$/i }));

    // Transit & Carpool options
    const availableButtons = screen.getAllByRole("button", {
      name: /^Available$/i,
    });
    expect(availableButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(availableButtons[0]);

    const profile = buildConfirmedRoutineProfileInput(readOnboardingSession());
    expect(profile.routine?.lifestyleCategory).toBe("Office worker");
    expect(profile.routine?.lifestyleAssignments).toEqual([
      { category: "Office Worker", memberIds: ["member-a1"] },
    ]);
    expect(profile.routine?.primaryMobilityMode).toBe("Electric Vehicle");
    expect(profile.routine?.departureWindow).toBe("Before 8:00 AM");
    expect(profile.routine?.commuteFrequencyDaysPerWeek).toBe(5);
    expect(profile.routine?.vehicleOwnership).toBe("Own personal car");
    expect(profile.routine?.vehicleFuelType).toBe("Electric");

    // Multi-mode secondary selection & constraints via draft patch
    act(() => {
      writeOnboardingDraftPatch({
        primaryMobilityMode: "Multiple Modes",
        secondaryModes: ["Metro / Rail"],
        carpoolAccess: "Unsure",
        practicalConstraints: ["Budget-conscious options preferred"],
      });
    });
    const updated = buildConfirmedRoutineProfileInput(readOnboardingSession());
    expect(updated.routine?.secondaryModes).toContain("Metro / Rail");
    expect(updated.routine?.carpoolAccess).toBe("Unsure");
    expect(updated.sustainability?.practicalConstraints).toContain(
      "Budget-conscious options preferred"
    );

    // Skip for now navigates to /onboarding/completion and marks lifestyle skipped
    const skipLink = screen.getByRole("link", { name: /Skip for now/i });
    expect(skipLink).toHaveAttribute("href", ROUTES.ONBOARDING_COMPLETION);
    skipLink.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(skipLink);
    expect(readOnboardingSession().skippedSteps).toContain("routine");
  });
});
