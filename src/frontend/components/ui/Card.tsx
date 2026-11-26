import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";
import styles from "./Card.module.css";

export type CardVariant = "tonal" | "elevated" | "glass" | "subtle";
export type CardPadding = "sm" | "md" | "lg";

export interface CardProps {
  variant?: CardVariant;
  padding?: CardPadding;
  as?: "div" | "section" | "article";
  className?: string;
  children: ReactNode;
}

const PADDING_CLASS: Record<CardPadding, string> = {
  sm: styles.paddingSm,
  md: styles.paddingMd,
  lg: styles.paddingLg,
};

/**
 * Tonal and frosted-glass container card matching Atmospheric Obsidian depth levels.
 */
export function Card({
  variant = "tonal",
  padding = "md",
  as: Component = "div",
  className,
  children,
}: CardProps) {
  return (
    <Component
      className={cn(
        styles.card,
        styles[variant],
        PADDING_CLASS[padding],
        className
      )}
    >
      {children}
    </Component>
  );
}
