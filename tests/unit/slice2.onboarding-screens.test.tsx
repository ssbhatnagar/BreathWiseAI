import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import OnboardingWelcomePage from "@/app/onboarding/welcome/page";
import OnboardingHouseholdPage from "@/app/onboarding/household/page";
import OnboardingHomePage from "@/app/onboarding/home/page";
import OnboardingRoutinePage from "@/app/onboarding/routine/page";
import OnboardingCompletionPage from "@/app/onboarding/completion/page";
import OnboardingReviewRedirectPage from "@/app/onboarding/review/page";
import {
  readOnboardingSession,
  resetOnboardingDraft,
  writeOnboardingVisualLocation,
} from "@/frontend/services/onboarding-context.client";
import { ReduxProvider } from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";
import { MAX_HOUSEHOLD_MEMBERS } from "@/shared/types/routine";

const mockPush = jest.fn();
const mockRedirect = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

function renderWithRedux(ui: ReactNode) {
  return render(<ReduxProvider>{ui}</ReduxProvider>);
}

describe("Slice 2 Checkpoint B — Revised Compact Onboarding Journey Integration", () => {
  beforeEach(() => {
    resetOnboardingDraft();
    mockPush.mockReset();
    mockRedirect.mockReset();
  });

  it("renders Welcome with clean skyline hero and Step 1 CTA to location", () => {
    renderWithRedux(<OnboardingWelcomePage />);

    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-stage", "welcome");
    expect(hero).toHaveAttribute("data-landmark", "indian-skyline");
    expect(
      screen.getByRole("link", { name: /Let's Get Started/i })
    ).toHaveAttribute("href", ROUTES.ONBOARDING_LOCATION);
  });

  it("renders Screen 2 Household with individual member creation (+ Add Adult/Child/Senior), sensitivities, pets, and 20-member cap", () => {
    writeOnboardingVisualLocation({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    });

    renderWithRedux(<OnboardingHouseholdPage />);

    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-stage", "household");
    expect(hero).toHaveAttribute("data-landmark", "hawa-mahal");

    fireEvent.click(screen.getByRole("button", { name: /\+ Add Adult/i }));
    fireEvent.click(screen.getByRole("button", { name: /\+ Add Child/i }));
    fireEvent.click(screen.getByRole("button", { name: /\+ Add Senior/i }));

    // Newest member appears at top with per-member sensitivity controls
    const asthmaButtons = screen.getAllByRole("button", {
      name: /Asthma \/ Sensitive Airways/i,
    });
    expect(asthmaButtons.length).toBe(3);
    fireEvent.click(asthmaButtons[0]);
    expect(asthmaButtons[0]).toHaveAttribute("aria-pressed", "true");

    const preferNotBtns = screen.getAllByRole("button", {
      name: /Prefer not to say/i,
    });
    fireEvent.click(preferNotBtns[0]);
    expect(preferNotBtns[0]).toHaveAttribute("aria-pressed", "true");
    expect(asthmaButtons[0]).toHaveAttribute("aria-pressed", "false");

    const petsBtn = screen.getByRole("button", {
      name: /Pets \/ indoor allergens present/i,
    });
    fireEvent.click(petsBtn);
    expect(petsBtn).toHaveAttribute("aria-pressed", "true");

    expect(
      screen.getByRole("link", { name: /Continue to Home Context/i })
    ).toHaveAttribute("href", ROUTES.ONBOARDING_HOME);
    expect(
      screen.getByRole("link", { name: /Skip for now/i })
    ).toHaveAttribute("href", ROUTES.ONBOARDING_HOME);

    // Add up to MAX_HOUSEHOLD_MEMBERS (already added 3, add 17 more -> capped at 20)
    const addAdultBtn = screen.getByRole("button", { name: /\+ Add Adult/i });
    for (let i = 3; i < MAX_HOUSEHOLD_MEMBERS; i += 1) {
      fireEvent.click(addAdultBtn);
    }
    expect(addAdultBtn).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /\+ Add Child/i })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /\+ Add Senior/i })
    ).toBeDisabled();
  });

  it("renders Screen 3 Home with strict compact cards (A, B, C, F) and zero external API calls", () => {
    const fetchMock = jest.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      renderWithRedux(<OnboardingHomePage />);

      expect(screen.getAllByText(/Step 3 of 4/i).length).toBeGreaterThanOrEqual(1);
      const hero = screen.getByTestId("atmospheric-backdrop-hero");
      expect(hero).toHaveAttribute("data-stage", "home");
      expect(hero).toHaveAttribute("data-landmark", "indian-skyline");

      const villaRadio = screen.getByRole("radio", {
        name: /Independent House/i,
      });
      fireEvent.click(villaRadio);
      expect(villaRadio).toHaveAttribute("aria-checked", "true");

      const threeRooms = screen.getByRole("button", { name: /3 rooms/i });
      fireEvent.click(threeRooms);
      expect(threeRooms).toHaveAttribute("aria-pressed", "true");

      const sealedChip = screen.getByRole("button", {
        name: /Sealed during smog/i,
      });
      fireEvent.click(sealedChip);
      expect(sealedChip).toHaveAttribute("aria-pressed", "true");

      const balconyChip = screen.getByRole("button", {
        name: /Has balcony \/ terrace/i,
      });
      fireEvent.click(balconyChip);
      expect(balconyChip).toHaveAttribute("aria-pressed", "true");

      const incenseChip = screen.getByRole("button", {
        name: /Incense \/ Dhoop/i,
      });
      fireEvent.click(incenseChip);
      expect(incenseChip).toHaveAttribute("aria-pressed", "true");

      // Legacy Air Purifier card must not appear on Screen 3 Home
      expect(screen.queryByRole("radio", { name: /Yes, active/i })).not.toBeInTheDocument();

      expect(
        screen.getByRole("link", { name: /Continue to Lifestyle & Routine/i })
      ).toHaveAttribute("href", ROUTES.ONBOARDING_ROUTINE);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("renders Screen 4 Progressive Lifestyle & Routine aligned with India Gate landmark and CTA to /onboarding/completion", () => {
    writeOnboardingVisualLocation({
      city: "New Delhi",
      state: "Delhi",
      country: "India",
    });

    renderWithRedux(<OnboardingRoutinePage />);

    expect(screen.getAllByText(/Step 4 of 4/i).length).toBeGreaterThanOrEqual(1);
    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-stage", "routine");
    expect(hero).toHaveAttribute("data-landmark", "india-gate");

    fireEvent.click(screen.getByRole("button", { name: /^Office Worker/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Outdoor Activities/i }));

    const cyclingBtn = screen.getByRole("radio", {
      name: /^Cycling/i,
    });
    fireEvent.click(cyclingBtn);
    expect(cyclingBtn).toHaveAttribute("aria-checked", "true");

    const earlyWindowBtn = screen.getByRole("button", {
      name: /Before 8:00 AM/i,
    });
    fireEvent.click(earlyWindowBtn);
    expect(earlyWindowBtn).toHaveAttribute("aria-pressed", "true");

    expect(
      screen.getByRole("link", { name: /Get My Recommendations/i })
    ).toHaveAttribute("href", ROUTES.ONBOARDING_COMPLETION);
  });

  it("renders read-only Recommendation Generation Screen and redirects legacy /onboarding/review to /recommendations", () => {
    writeOnboardingVisualLocation({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    });

    const { unmount } = renderWithRedux(<OnboardingCompletionPage />);
    expect(
      screen.getByRole("heading", { name: /Generating Your Personal Report/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/P1 — Low-Emission Daily Routines/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/P2 — Indoor Air Quality Hacks/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/P3 — Sustainable Alternatives/i)
    ).toBeInTheDocument();
    expect(readOnboardingSession().draft.visualLocation?.city).toBe("Jaipur");
    unmount();

    OnboardingReviewRedirectPage();
    expect(mockRedirect).toHaveBeenCalledWith(ROUTES.RECOMMENDATIONS);
  });
});
