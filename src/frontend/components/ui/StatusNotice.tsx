import { AlertTriangle, Inbox, Info, Loader2 } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { Button } from "./Button";
import styles from "./StatusNotice.module.css";

export type StatusNoticeVariant = "loading" | "error" | "empty" | "info";

export interface StatusNoticeProps {
  variant: StatusNoticeVariant;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

const VARIANT_ICON = {
  loading: <Loader2 className={styles.spinner} size={20} />,
  error: <AlertTriangle size={20} />,
  empty: <Inbox size={20} />,
  info: <Info size={20} />,
} as const;

/**
 * Reusable feedback notice for loading, error, empty, and informational states.
 */
export function StatusNotice({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: StatusNoticeProps) {
  const isError = variant === "error";

  return (
    <div
      className={cn(styles.notice, isError && styles.error, className)}
      role={isError ? "alert" : "status"}
    >
      <div className={styles.header}>
        <span aria-hidden="true" className={styles.iconBox}>
          {VARIANT_ICON[variant]}
        </span>
        <div className={styles.copy}>
          <p className={styles.title}>{title}</p>
          {description && <p className={styles.description}>{description}</p>}
        </div>
      </div>
      {actionLabel && onAction && (
        <div className={styles.actions}>
          <Button onClick={onAction} size="sm" variant="secondary">
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
