import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import styles from "./SelectionChip.module.css";

export interface SelectionChipProps {
  label: string;
  selected: boolean;
  onToggle: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Toggleable pill chip supporting keyboard navigation and aria-pressed semantics.
 */
export function SelectionChip({
  label,
  selected,
  onToggle,
  icon,
  disabled = false,
  className,
}: SelectionChipProps) {
  return (
    <button
      aria-pressed={selected}
      className={cn(styles.chip, selected && styles.selected, className)}
      disabled={disabled}
      onClick={onToggle}
      type="button"
    >
      {icon && (
        <span aria-hidden="true" className={styles.icon}>
          {icon}
        </span>
      )}
      <span>{label}</span>
      {selected && (
        <span aria-hidden="true" className={styles.icon}>
          <Check size={14} />
        </span>
      )}
    </button>
  );
}
