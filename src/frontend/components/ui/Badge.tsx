import type { ReactNode } from "react";
import type { UiTone } from "@/shared/types/common";
import { cn } from "@/shared/utils/cn";
import styles from "./Badge.module.css";

export interface BadgeProps {
  tone?: UiTone;
  showDot?: boolean;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * Compact semantic telemetry or status pill badge.
 */
export function Badge({
  tone = "primary",
  showDot = false,
  icon,
  className,
  children,
}: BadgeProps) {
  return (
    <span className={cn(styles.badge, styles[tone], className)}>
      {showDot && <span aria-hidden="true" className={styles.dot} />}
      {icon && (
        <span aria-hidden="true" className={styles.icon}>
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}
