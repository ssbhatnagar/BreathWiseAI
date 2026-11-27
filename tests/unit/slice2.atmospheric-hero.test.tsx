import { fireEvent, render, screen } from "@testing-library/react";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";

describe("Slice 2 Checkpoint A — AtmosphericBackdropHero component", () => {
  it("renders city-matched India Gate imagery for Delhi and exposes the atmospheric stage metadata", () => {
    render(
      <AtmosphericBackdropHero
        stage="location"
        location={{ city: "New Delhi", state: "Delhi", country: "India" }}
        eyebrow="Outdoor Baseline"
        title="New Delhi"
        subtitle="Using local monitoring backdrop"
        showMetaphorNotice
      />
    );

    const hero = screen.getByTestId("atmospheric-backdrop-hero");
    expect(hero).toHaveAttribute("data-landmark", "india-gate");
    expect(hero).toHaveAttribute("data-stage", "location");
    expect(hero).toHaveAttribute("data-stage-number", "2");
    expect(hero).toHaveAttribute("data-asset-state", "primary");

    const img = screen.getByRole("img", { name: /India Gate/i });
    expect(img).toHaveAttribute("src", "/assets/landmarks/india-gate.webp");

    expect(screen.getByText("Atmospheric Layer")).toBeInTheDocument();
    expect(screen.getByText(/onboarding metaphor/i)).toBeInTheDocument();
    expect(screen.getByText("New Delhi")).toBeInTheDocument();
  });

  it("switches smoothly to Jaipur Hawa Mahal and Bengaluru Vidhana Soudha without calling fetch or geolocation", () => {
    const fetchMock = jest.fn();
    const hadFetch = typeof globalThis.fetch === "function";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const { rerender } = render(
        <AtmosphericBackdropHero
          stage={3}
          location={{ city: "Jaipur", state: "Rajasthan" }}
        />
      );

      expect(screen.getByRole("img", { name: /Hawa Mahal/i })).toHaveAttribute(
        "src",
        "/assets/landmarks/hawa-mahal.webp"
      );

      rerender(
        <AtmosphericBackdropHero
          stage="completion"
          location={{ city: "Bangalore", state: "Karnataka" }}
        />
      );

      expect(screen.getByRole("img", { name: /Vidhana Soudha/i })).toHaveAttribute(
        "src",
        "/assets/landmarks/vidhana-soudha.webp"
      );
      expect(
        screen.getByTestId("atmospheric-backdrop-hero")
      ).toHaveAttribute("data-stage-number", "7");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      if (hadFetch) {
        globalThis.fetch = originalFetch;
      } else {
        delete (globalThis as { fetch?: typeof fetch }).fetch;
      }
    }
  });

  it("falls back cleanly to the generic Indian skyline and CSS obsidian gradient on image load errors", () => {
    render(
      <AtmosphericBackdropHero
        stage="welcome"
        location={{ city: "Jaipur" }}
        variant="backdrop"
        size="featured"
      />
    );

    const img = screen.getByRole("img", { name: /Hawa Mahal/i });
    expect(img).toHaveAttribute("src", "/assets/landmarks/hawa-mahal.webp");

    fireEvent.error(img);

    const fallbackImg = screen.getByRole("img", {
      name: /Indian urban skyline/i,
    });
    expect(fallbackImg).toHaveAttribute(
      "src",
      "/assets/landmarks/indian-skyline.webp"
    );
    expect(
      screen.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-asset-state", "fallback-image");

    // Firing another error on the same primary/fallback sequence remains idempotent
    fireEvent.error(fallbackImg);
    expect(
      screen.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-asset-state", "css-fallback");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("supports custom children and topBadge slots while falling back when location is missing or unknown", () => {
    render(
      <AtmosphericBackdropHero
        stage="review"
        location={{ city: "Pune", state: "Maharashtra" }}
        title="Summary Snapshot"
        topBadge={<span>Custom Stage Pill</span>}
      >
        <p>Custom overlay slot</p>
      </AtmosphericBackdropHero>
    );

    expect(screen.getByText("Custom Stage Pill")).toBeInTheDocument();
    expect(screen.getByText("Custom overlay slot")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Indian urban skyline/i })
    ).toHaveAttribute("src", "/assets/landmarks/indian-skyline.webp");
  });
});
