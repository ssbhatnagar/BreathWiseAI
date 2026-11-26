import { render, screen } from "@testing-library/react";
import HomePage from "@/app/page";

describe("HomePage (Foundation Verification View)", () => {
  it("renders BreatheWise AI heading and Foundation readiness status inside landmarks", () => {
    render(<HomePage />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    const heading = screen.getByRole("heading", {
      level: 1,
      name: /BreatheWise AI/i,
    });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText(/Foundation Ready/i)).toBeInTheDocument();
  });

  it("does not render excluded MVP features (auth, P1/P2/P3, onboarding, or mock AQI)", () => {
    render(<HomePage />);

    expect(screen.queryByText(/Sign in/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PM2\.5/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Let's Get Started/i)).not.toBeInTheDocument();
  });
});
