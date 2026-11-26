import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";
import styles from "./PageContainer.module.css";

export type PageContainerWidth = "default" | "narrow" | "prose";

export interface PageContainerProps {
  width?: PageContainerWidth;
  className?: string;
  children: ReactNode;
}

/**
 * Responsive layout container enforcing mobile-first padding and desktop max-width constraints.
 */
export function PageContainer({
  width = "default",
  className,
  children,
}: PageContainerProps) {
  return (
    <div
      className={cn(styles.container, styles[width], className)}
      data-page-container={width}
    >
      {children}
    </div>
  );
}
