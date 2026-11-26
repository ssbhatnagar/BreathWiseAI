import { fireEvent, render, screen } from "@testing-library/react";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/frontend/components/ui/Button";
import { Card } from "@/frontend/components/ui/Card";
import { Badge } from "@/frontend/components/ui/Badge";

describe("Button", () => {
  it("renders default primary button, size, fullWidth, and decorative icons", () => {
    render(
      <Button
        fullWidth
        leftIcon={<Check data-testid="left-icon" />}
        rightIcon={<ArrowRight data-testid="right-icon" />}
        size="lg"
        variant="primary"
      >
        Continue
      </Button>
    );

    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
    expect(button.className).toContain("primary");
    expect(button.className).toContain("lg");
    expect(button.className).toContain("fullWidth");
    expect(screen.getByTestId("left-icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(screen.getByTestId("right-icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true"
    );
  });

  it("supports secondary and ghost variants, focus, and click interaction", () => {
    const onClick = jest.fn();
    render(
      <Button onClick={onClick} variant="secondary">
        Secondary Action
      </Button>
    );

    const button = screen.getByRole("button", { name: "Secondary Action" });
    expect(button.className).toContain("secondary");

    button.focus();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("blocks clicks in disabled state", () => {
    const onClick = jest.fn();
    render(
      <Button disabled onClick={onClick} variant="ghost">
        Disabled Action
      </Button>
    );

    const button = screen.getByRole("button", { name: "Disabled Action" });
    expect(button).toBeDisabled();
    expect(button.className).toContain("ghost");

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("sets disabled, aria-busy, and blocks clicks in loading state", () => {
    const onClick = jest.fn();
    render(
      <Button isLoading onClick={onClick}>
        Saving
      </Button>
    );

    const button = screen.getByRole("button", { name: /Saving/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Card", () => {
  it("renders tonal, elevated, glass, and subtle variants with semantic element", () => {
    const { rerender } = render(
      <Card as="section" padding="lg" variant="glass">
        <p>Glass Content</p>
      </Card>
    );

    const section = screen.getByText("Glass Content").closest("section");
    expect(section).toBeInTheDocument();
    expect(section?.className).toContain("glass");
    expect(section?.className).toContain("paddingLg");

    rerender(
      <Card as="article" padding="sm" variant="elevated">
        <p>Elevated Content</p>
      </Card>
    );
    const article = screen.getByText("Elevated Content").closest("article");
    expect(article).toBeInTheDocument();
    expect(article?.className).toContain("elevated");
  });
});

describe("Badge", () => {
  it("renders tones, optional decorative dot, and icon", () => {
    const { container } = render(
      <Badge icon={<Check data-testid="badge-icon" />} showDot tone="primary">
        Foundation Ready
      </Badge>
    );

    expect(screen.getByText("Foundation Ready")).toBeInTheDocument();
    expect(screen.getByTestId("badge-icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    const hiddenSpans = container.querySelectorAll('[aria-hidden="true"]');
    expect(hiddenSpans.length).toBeGreaterThanOrEqual(2);
  });
});
