import { fireEvent, render, screen } from "@testing-library/react";
import { AppShell, Badge, Button, Card, PageContainer } from "@/frontend/components";
import HomePage from "@/app/page";
import ErrorBoundary from "@/app/error";

describe("Foundation UI integration", () => {
  it("integrates HomePage with AppShell, PageContainer, Card, and Badge cleanly", () => {
    render(<HomePage />);

    const banner = screen.getByRole("banner");
    const main = screen.getByRole("main");
    const h1 = screen.getByRole("heading", { level: 1 });
    const healthLink = screen.getByRole("link", { name: /Health Endpoint/i });

    expect(banner).toBeInTheDocument();
    expect(main).toContainElement(h1);
    expect(healthLink).toHaveAttribute("href", "/api/health");
  });

  it("exports reusable layout and UI primitives consistently from the component barrel", () => {
    render(
      <AppShell badgeText="Verified">
        <PageContainer width="narrow">
          <Card variant="subtle">
            <Badge tone="neutral">Neutral</Badge>
            <Button size="sm" variant="ghost">
              Action
            </Button>
          </Card>
        </PageContainer>
      </AppShell>
    );

    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText("Neutral")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Action" })).toBeInTheDocument();
  });

  it("propagates segment error state through ErrorBoundary and StatusNotice", () => {
    const reset = jest.fn();
    render(
      <ErrorBoundary
        error={Object.assign(new Error("Crash"), { digest: "abc123" })}
        reset={reset}
      />
    );

    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
