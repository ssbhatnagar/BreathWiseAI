import { isValidElement } from "react";
import { render, screen } from "@testing-library/react";
import RootLayout, { metadata, viewport } from "@/app/layout";
import { AppShell } from "@/frontend/components/layout/AppShell";
import { PageContainer } from "@/frontend/components/layout/PageContainer";

describe("RootLayout", () => {
  it("defines BreatheWise AI metadata and accessible zoomable viewport", () => {
    expect(metadata.title).toBe("BreatheWise AI");
    expect(viewport.width).toBe("device-width");
    expect(viewport.initialScale).toBe(1);
    expect(viewport.userScalable).not.toBe(false);
    expect(viewport.maximumScale).toBeUndefined();
  });

  it("wraps children inside html lang=en and body elements", () => {
    const element = RootLayout({ children: <div>Child Content</div> });

    expect(isValidElement(element)).toBe(true);
    expect(element.type).toBe("html");
    expect(element.props.lang).toBe("en");
  });
});

describe("PageContainer", () => {
  it("applies narrow, default, and prose responsive width presets", () => {
    const { rerender, container } = render(
      <PageContainer width="narrow">
        <p>Narrow</p>
      </PageContainer>
    );
    expect(container.firstElementChild?.className).toContain("narrow");

    rerender(
      <PageContainer width="prose">
        <p>Prose</p>
      </PageContainer>
    );
    expect(container.firstElementChild?.className).toContain("prose");
  });
});

describe("AppShell", () => {
  it("renders header, main, optional desktop aside, and footer without auth links", () => {
    render(
      <AppShell
        aside={<div>Context Panel</div>}
        badgeText="Foundation F1–F6"
      >
        <div>Main Slot</div>
      </AppShell>
    );

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Main Slot");
    expect(screen.getByRole("complementary")).toHaveTextContent(
      "Context Panel"
    );
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByText("Foundation F1–F6")).toBeInTheDocument();
    expect(screen.queryByText(/Sign in/i)).not.toBeInTheDocument();
  });
});
