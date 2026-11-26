import { cn } from "@/shared/utils/cn";
import styles from "./StepProgressBar.module.css";

export interface StepProgressBarProps {
  currentStep: number;
  totalSteps: number;
  label?: string;
  className?: string;
}

/**
 * Multi-segment linear step progress indicator with boundary clamping and ARIA metadata.
 */
export function StepProgressBar({
  currentStep,
  totalSteps,
  label = "Progress",
  className,
}: StepProgressBarProps) {
  const safeTotal = totalSteps > 0 ? Math.floor(totalSteps) : 1;
  const safeCurrent = Math.min(Math.max(Math.floor(currentStep), 1), safeTotal);

  return (
    <div
      aria-label={label}
      aria-valuemax={safeTotal}
      aria-valuemin={1}
      aria-valuenow={safeCurrent}
      className={cn(styles.track, className)}
      role="progressbar"
    >
      {Array.from({ length: safeTotal }, (_, index) => {
        const stepNumber = index + 1;
        const isCompleted = stepNumber < safeCurrent;
        const isActive = stepNumber === safeCurrent;

        return (
          <span
            key={stepNumber}
            className={cn(
              styles.segment,
              isCompleted && styles.completed,
              isActive && styles.active
            )}
          />
        );
      })}
    </div>
  );
}
