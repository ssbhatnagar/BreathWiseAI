import { fireEvent, render, screen } from "@testing-library/react";
import { Search } from "lucide-react";
import { Input } from "@/frontend/components/ui/Input";
import { SelectionChip } from "@/frontend/components/ui/SelectionChip";
import { StepProgressBar } from "@/frontend/components/ui/StepProgressBar";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";

describe("Input", () => {
  it("associates label, hint, focus, and change events cleanly", () => {
    const onChange = jest.fn();
    render(
      <Input
        hint="Enter your city or locality"
        id="city-input"
        label="Location"
        leadingIcon={<Search data-testid="search-icon" />}
        onChange={onChange}
        value=""
      />
    );

    const input = screen.getByLabelText("Location");
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-describedby", "city-input-hint");
    expect(input).not.toHaveAttribute("aria-invalid", "true");

    input.focus();
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: "Delhi" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("renders error alert with aria-invalid and handles clear button accessibility", () => {
    const onClear = jest.fn();
    render(
      <Input
        clearAriaLabel="Clear location input"
        error="Location is required"
        id="city-error-input"
        label="Location"
        onChange={jest.fn()}
        onClear={onClear}
        value="Mandir Marg"
      />
    );

    const input = screen.getByLabelText("Location");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "city-error-input-error");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Location is required");

    const clearBtn = screen.getByRole("button", {
      name: "Clear location input",
    });
    fireEvent.click(clearBtn);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("suppresses clear button when value is empty or input is disabled", () => {
    const onClear = jest.fn();
    const { rerender } = render(
      <Input
        disabled
        id="disabled-input"
        label="Location"
        onChange={jest.fn()}
        onClear={onClear}
        value="Delhi"
      />
    );

    expect(screen.getByLabelText("Location")).toBeDisabled();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(
      <Input
        id="empty-input"
        label="Location"
        onChange={jest.fn()}
        onClear={onClear}
        value=""
      />
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("generates an accessible id automatically when id prop is omitted", () => {
    render(<Input label="Locality" defaultValue="Mandir Marg" />);
    const input = screen.getByLabelText("Locality");
    expect(input.id).toBeTruthy();
  });
});

describe("SelectionChip", () => {
  it("toggles aria-pressed state and blocks interaction when disabled", () => {
    const onToggle = jest.fn();
    const { rerender } = render(
      <SelectionChip label="Asthma" onToggle={onToggle} selected={false} />
    );

    const chip = screen.getByRole("button", { name: "Asthma" });
    expect(chip).toHaveAttribute("aria-pressed", "false");

    chip.focus();
    expect(chip).toHaveFocus();

    fireEvent.click(chip);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <SelectionChip label="Asthma" onToggle={onToggle} selected={true} />
    );
    expect(chip).toHaveAttribute("aria-pressed", "true");

    rerender(
      <SelectionChip
        disabled
        label="Asthma"
        onToggle={onToggle}
        selected={true}
      />
    );
    expect(chip).toBeDisabled();
    fireEvent.click(chip);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe("StepProgressBar", () => {
  it("exposes accessible progressbar attributes and clamps boundary values", () => {
    const { rerender } = render(
      <StepProgressBar currentStep={2} label="Onboarding progress" totalSteps={5} />
    );

    const bar = screen.getByRole("progressbar", { name: "Onboarding progress" });
    expect(bar).toHaveAttribute("aria-valuemin", "1");
    expect(bar).toHaveAttribute("aria-valuemax", "5");
    expect(bar).toHaveAttribute("aria-valuenow", "2");

    rerender(<StepProgressBar currentStep={0} totalSteps={5} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1"
    );

    rerender(<StepProgressBar currentStep={99} totalSteps={5} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "5"
    );

    rerender(<StepProgressBar currentStep={1} totalSteps={0} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuemax",
      "1"
    );
  });
});

describe("StatusNotice", () => {
  it("renders alert role on error and status role on loading/info with retry button", () => {
    const onAction = jest.fn();
    const { rerender } = render(
      <StatusNotice
        actionLabel="Try Again"
        description="Unable to reach service."
        onAction={onAction}
        title="Something went wrong"
        variant="error"
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    const retryBtn = screen.getByRole("button", { name: "Try Again" });
    fireEvent.click(retryBtn);
    expect(onAction).toHaveBeenCalledTimes(1);

    rerender(
      <StatusNotice
        description="Preparing workspace..."
        title="Loading"
        variant="loading"
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });
});
