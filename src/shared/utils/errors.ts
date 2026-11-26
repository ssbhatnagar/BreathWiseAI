import { HTTP_STATUS } from "@/shared/constants/app";

/**
 * Base operational error for predictable domain and HTTP error mapping.
 */
export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;
  public readonly isOperational: boolean;

  constructor(
    code: string,
    message: string,
    statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("VALIDATION_ERROR", message, HTTP_STATUS.BAD_REQUEST, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found.") {
    super("NOT_FOUND", message, HTTP_STATUS.NOT_FOUND);
  }
}

export class InternalServerError extends AppError {
  constructor(message = "An internal server error occurred.") {
    super("INTERNAL_SERVER_ERROR", message, HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}

/**
 * Type guard verifying whether an unknown thrown value is an AppError.
 */
export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
