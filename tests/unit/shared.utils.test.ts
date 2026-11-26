import { cn } from "@/shared/utils/cn";
import {
  AppError,
  InternalServerError,
  NotFoundError,
  ValidationError,
  isAppError,
} from "@/shared/utils/errors";

describe("cn utility", () => {
  it("joins valid class names with single spaces", () => {
    expect(cn("btn", "btn-primary", "active")).toBe("btn btn-primary active");
  });

  it("ignores falsy and whitespace-only values", () => {
    expect(cn("card", false, null, undefined, "", "   ", "card-glass")).toBe(
      "card card-glass"
    );
  });

  it("returns an empty string when no valid classes are passed", () => {
    expect(cn(false, undefined, null, "")).toBe("");
  });
});

describe("AppError hierarchy", () => {
  it("constructs base AppError and subclasses with expected status codes", () => {
    const base = new AppError("CUSTOM", "Base error", 418, { field: "x" });
    const validation = new ValidationError("Invalid input", { key: "env" });
    const notFound = new NotFoundError("Resource missing");
    const internal = new InternalServerError();

    expect(base).toBeInstanceOf(Error);
    expect(base).toBeInstanceOf(AppError);
    expect(base.code).toBe("CUSTOM");
    expect(base.statusCode).toBe(418);
    expect(base.details).toEqual({ field: "x" });
    expect(base.isOperational).toBe(true);

    expect(validation.code).toBe("VALIDATION_ERROR");
    expect(validation.statusCode).toBe(400);
    expect(validation.details).toEqual({ key: "env" });

    expect(notFound.code).toBe("NOT_FOUND");
    expect(notFound.statusCode).toBe(404);

    expect(internal.code).toBe("INTERNAL_SERVER_ERROR");
    expect(internal.statusCode).toBe(500);
  });

  it("identifies AppError instances accurately with isAppError", () => {
    expect(isAppError(new ValidationError("bad"))).toBe(true);
    expect(isAppError(new Error("standard"))).toBe(false);
    expect(isAppError(null)).toBe(false);
    expect(isAppError(undefined)).toBe(false);
    expect(isAppError("error string")).toBe(false);
    expect(isAppError({ code: "VALIDATION_ERROR", statusCode: 400 })).toBe(
      false
    );
  });
});
