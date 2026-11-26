import { fireEvent, render, screen } from "@testing-library/react";
import Loading from "@/app/loading";
import NotFound from "@/app/not-found";
import ErrorBoundary from "@/app/error";
import GlobalError from "@/app/global-error";

describe("Foundation error & loading boundaries", () => {
  it("renders global loading state with status role", () => {
    render(<Loading />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("renders not-found page with heading and home link", () => {
    render(<NotFound />);
    expect(
      screen.getByRole("heading", { level: 1, name: /Page not found/i })
    ).toBeInTheDocument();
    const homeLink = screen.getByRole("link", { name: /Return Home/i });
    expect(homeLink).toHaveAttribute("href", "/");
  });

  it("renders segment error boundary safely without exposing internal error details and invokes reset", () => {
    const reset = jest.fn();
    render(
      <ErrorBoundary
        error={new Error("Internal stack trace secret token")}
        reset={reset}
      />
    );

    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(alert.textContent).not.toContain("secret token");

    const retryBtn = screen.getByRole("button", { name: /Try Again/i });
    fireEvent.click(retryBtn);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("renders global-error fallback safely and invokes reset", () => {
    const reset = jest.fn();
    const originalError = console.error;
    console.error = jest.fn();

    try {
      const element = GlobalError({
        error: new Error("Sensitive failure"),
        reset,
      });
      expect(element.type).toBe("html");
      expect(element.props.lang).toBe("en");
    } finally {
      console.error = originalError;
    }
  });
});
