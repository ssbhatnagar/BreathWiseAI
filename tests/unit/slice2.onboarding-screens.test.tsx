import { fireEvent, render, screen } from "@testing-library/react";
import OnboardingIndexPage from "@/app/onboarding/page";
import OnboardingWelcomePage from "@/app/onboarding/welcome/page";
import OnboardingHouseholdPage from "@/app/onboarding/household/page";
import OnboardingHomePage from "@/app/onboarding/home/page";
import OnboardingRoutinePage from "@/app/onboarding/routine/page";
import OnboardingReviewPage from "@/app/onboarding/review/page";
import OnboardingCompletionPage from "@/app/onboarding/completion/page";
import { ONBOARDING_SCREENS } from "@/frontend/constants/onboarding-flow";
import {
  resetOnboardingDraft,
  writeOnboardingDraftPatch,
  writeOnboardingVisualLocation,
} from "@/frontend/services/onboarding-context.client";

const mockRedirect = jest.fn();
jest.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

describe("Slice 2 Checkpoint B — Seven-Screen Stitch Onboarding Integration", () => {
  beforeEach(() => {
    resetOnboardingDraft();
    mockRedirect.mockClear();
  });

  it("maps all seven canonical screen routes and progress counts cleanly and redirects /onboarding", () => {
    expect(Object.keys(ONBOARDING_SCREENS)).toHaveLength(7);
    OnboardingIndexPage();
    expect(mockRedirect).toHaveBeenCalledWith("/onboarding/welcome");
  });

  it("renders Screen 1 Welcome aligned with Stitch P1–P3 overview and /onboarding/location CTA", () => {
    writeOnboardingVisualLocation({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    });

    render(<OnboardingWelcomePage />);

    expect(screen.getByText(/Step 01 \/ 04/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Breathe with clarity/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Low-Emission Daily Routines/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Indoor Air Quality Guidance/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Environmental Sustainability Impact/i)
    ).toBeInTheDocument();

    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-stage", "welcome");
    expect(hero).toHaveAttribute("data-stage-number", "1");
    expect(hero).toHaveAttribute("data-landmark", "hawa-mahal");

    const cta = screen.getByRole("link", { name: /Get Started/i });
    expect(cta).toHaveAttribute("href", "/onboarding/location");
  });

  it("renders Screen 3 Household aligned with Stitch steppers, sensitivity sub-badges, Prefer not to say, and Skip link", () => {
    writeOnboardingVisualLocation({
      city: "Bengaluru",
      state: "Karnataka",
      country: "India",
    });

    render(<OnboardingHouseholdPage />);

    expect(screen.getByText("Step 2 of 5")).toBeInTheDocument();
    expect(screen.getByText(/High Respiratory Volume/i)).toBeInTheDocument();
    expect(screen.getByText(/Cardio-Vascular Sensitive/i)).toBeInTheDocument();
    expect(screen.getByText(/Daily Transit Exposure/i)).toBeInTheDocument();

    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-stage", "household");
    expect(hero).toHaveAttribute("data-stage-number", "3");
    expect(hero).toHaveAttribute("data-landmark", "vidhana-soudha");

    fireEvent.click(
      screen.getByRole("button", { name: /Increase children count/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Decrease children count/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Increase seniors count/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Decrease seniors count/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Increase adults count/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Decrease adults count/i })
    );
    expect(screen.getByTestId("household-total-badge")).toHaveTextContent(
      /3 MEMBERS SELECTED/i
    );

    const preferNotBtn = screen.getByRole("button", {
      name: /Prefer not to say/i,
    });
    fireEvent.click(preferNotBtn);
    expect(preferNotBtn).toHaveAttribute("aria-pressed", "true");

    const cardiacChip = screen.getByRole("button", {
      name: /Cardiac Sensitivity/i,
    });
    fireEvent.click(cardiacChip);
    expect(cardiacChip).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(cardiacChip);
    expect(cardiacChip).toHaveAttribute("aria-pressed", "false");

    expect(screen.getByRole("link", { name: /Go back/i })).toHaveAttribute(
      "href",
      "/onboarding/location"
    );
    expect(
      screen.getByRole("link", { name: /Continue to Home/i })
    ).toHaveAttribute("href", "/onboarding/home");
    expect(screen.getByRole("link", { name: /Skip for now/i })).toHaveAttribute(
      "href",
      "/onboarding/home"
    );
  });

  it("renders Screen 4 Home aligned with Stitch architecture, openings, purifier status, and indoor emissions without API calls", () => {
    const fetchMock = jest.fn();
    const hadFetch = typeof globalThis.fetch === "function";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      render(<OnboardingHomePage />);

      expect(
        screen.getByLabelText("Onboarding progress: Step 3 of 5")
      ).toBeInTheDocument();
      const hero = screen.getByTestId("atmospheric-backdrop-hero");
      expect(hero).toHaveAttribute("data-stage", "home");
      expect(hero).toHaveAttribute("data-stage-number", "4");
      expect(hero).toHaveAttribute("data-landmark", "indian-skyline");

      const villaRadio = screen.getByRole("radio", {
        name: /Independent House/i,
      });
      fireEvent.click(villaRadio);
      expect(villaRadio).toHaveAttribute("aria-checked", "true");

      const sealedChip = screen.getByRole("button", {
        name: /Sealed during smog/i,
      });
      fireEvent.click(sealedChip);
      expect(sealedChip).toHaveAttribute("aria-pressed", "true");

      const purifierActiveRadio = screen.getByRole("radio", {
        name: /Yes, active/i,
      });
      fireEvent.click(purifierActiveRadio);
      expect(purifierActiveRadio).toHaveAttribute("aria-checked", "true");

      const incenseChip = screen.getByRole("button", {
        name: /Incense \/ Dhoop/i,
      });
      fireEvent.click(incenseChip);
      expect(incenseChip).toHaveAttribute("aria-pressed", "true");

      expect(
        screen.getByRole("link", { name: /Continue to Routine/i })
      ).toHaveAttribute("href", "/onboarding/routine");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      if (hadFetch) {
        globalThis.fetch = originalFetch;
      } else {
        delete (globalThis as { fetch?: typeof fetch }).fetch;
      }
    }
  });

  it("renders Screen 5 Routine aligned with Stitch commute, departure window, work modality, and outdoor habits", () => {
    writeOnboardingVisualLocation({
      city: "New Delhi",
      state: "Delhi",
      country: "India",
    });

    render(<OnboardingRoutinePage />);

    expect(screen.getByText("Step 4 of 5")).toBeInTheDocument();
    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-stage", "routine");
    expect(hero).toHaveAttribute("data-stage-number", "5");
    expect(hero).toHaveAttribute("data-landmark", "india-gate");

    const cyclingBtn = screen.getByRole("radio", {
      name: /Cycling/i,
    });
    fireEvent.click(cyclingBtn);
    expect(cyclingBtn).toHaveAttribute("aria-checked", "true");

    const earlyWindowBtn = screen.getByRole("button", {
      name: /Before 8:00 AM/i,
    });
    fireEvent.click(earlyWindowBtn);
    expect(earlyWindowBtn).toHaveAttribute("aria-pressed", "true");

    const remoteBtn = screen.getByRole("button", {
      name: /Remote \/ Home/i,
    });
    fireEvent.click(remoteBtn);
    expect(remoteBtn).toHaveAttribute("aria-pressed", "true");

    const habitBtn = screen.getByRole("button", {
      name: /Errands on Foot/i,
    });
    fireEvent.click(habitBtn);
    expect(habitBtn).toHaveAttribute("aria-pressed", "true");

    expect(screen.queryByText(/64%/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Review Setup/i })).toHaveAttribute(
      "href",
      "/onboarding/review"
    );
  });

  it("renders Screen 6 Review and Screen 7 Completion aligned with Stitch emotional callout & non-measurement rules", () => {
    writeOnboardingVisualLocation({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    });
    writeOnboardingDraftPatch({
      purifierStatus: "Yes, active",
      hasAirPurifier: true,
    });

    const { unmount: unmountHousehold } = render(<OnboardingHouseholdPage />);
    expect(
      screen.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");
    unmountHousehold();

    const { unmount: unmountReview } = render(<OnboardingReviewPage />);
    expect(screen.getByText(/Step 5 of 5/i)).toBeInTheDocument();
    const reviewHero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(reviewHero).toHaveAttribute("data-stage", "review");
    expect(reviewHero).toHaveAttribute("data-stage-number", "6");
    expect(reviewHero).toHaveAttribute("data-landmark", "hawa-mahal");
    expect(screen.queryByText(/80%/)).not.toBeInTheDocument();
    expect(screen.getByText(/Yes, active/i)).toBeInTheDocument();
    expect(screen.getByText(/Three Pillars Context/i)).toBeInTheDocument();
    expect(screen.getByText("Daily Routine Guidance")).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Confirm & Complete Onboarding/i })
    ).toHaveAttribute("href", "/onboarding/completion");
    unmountReview();

    resetOnboardingDraft();
    const { unmount: unmountReviewFallback } = render(<OnboardingReviewPage />);
    expect(screen.getByText(/Indian City Fallback/i)).toBeInTheDocument();
    expect(screen.getByText(/No purifier/i)).toBeInTheDocument();
    unmountReviewFallback();

    render(<OnboardingCompletionPage />);
    const completionHero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(completionHero).toHaveAttribute("data-stage", "completion");
    expect(completionHero).toHaveAttribute("data-stage-number", "7");
    expect(completionHero).toHaveAttribute("data-landmark", "indian-skyline");
    expect(screen.getByText("Indian Urban Horizon")).toBeInTheDocument();
    expect(
      screen.getByText(/This is what we want you to experience in real life too/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Indoor Protection")).toBeInTheDocument();
    expect(screen.getByText("Sustainable Impact")).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(
      /visual transformation is a metaphor/i
    );
    expect(screen.queryByText(/AQI 28/i)).not.toBeInTheDocument();
  });
});
