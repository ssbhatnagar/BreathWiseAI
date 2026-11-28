import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { X } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import styles from "./Input.module.css";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  leadingIcon?: ReactNode;
  onClear?: () => void;
  clearAriaLabel?: string;
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Accessible text input with label, hint, error alert association, and optional clear button.
 */
export function Input({
  id,
  label,
  hint,
  error,
  leadingIcon,
  onClear,
  clearAriaLabel = "Clear input",
  inputRef,
  disabled,
  value,
  className,
  ...rest
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = errorId ?? hintId;

  const hasValue = typeof value === "string" ? value.length > 0 : Boolean(value);
  const showClear = Boolean(onClear && hasValue && !disabled);

  return (
    <div className={cn(styles.wrapper, className)}>
      <label className={styles.label} htmlFor={inputId}>
        {label}
      </label>
      <div
        className={cn(
          styles.control,
          error && styles.controlError,
          disabled && styles.controlDisabled
        )}
      >
        {leadingIcon && (
          <span aria-hidden="true" className={styles.leadingIcon}>
            {leadingIcon}
          </span>
        )}
        <input
          ref={inputRef}
          aria-describedby={describedBy}
          aria-invalid={error ? "true" : undefined}
          className={styles.input}
          disabled={disabled}
          id={inputId}
          value={value}
          {...rest}
        />
        {showClear && (
          <button
            aria-label={clearAriaLabel}
            className={styles.clearButton}
            onClick={onClear}
            type="button"
          >
            <X aria-hidden="true" size={14} />
          </button>
        )}
      </div>
      {error ? (
        <p className={styles.errorText} id={errorId} role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p className={styles.hint} id={hintId}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}
