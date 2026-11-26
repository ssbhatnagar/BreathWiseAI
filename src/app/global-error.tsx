"use client";

import { APP_NAME } from "@/shared/constants/app";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          backgroundColor: "#0e1515",
          color: "#dde4e3",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <main
          role="alert"
          style={{
            maxWidth: "480px",
            width: "100%",
            padding: "1.5rem",
            borderRadius: "1rem",
            backgroundColor: "#1a2121",
            border: "1px solid rgba(255, 180, 171, 0.35)",
          }}
        >
          <h1 style={{ fontSize: "1.35rem", marginBottom: "0.5rem" }}>
            {APP_NAME} encountered an unexpected error
          </h1>
          <p style={{ color: "#bacac5", marginBottom: "1rem" }}>
            Please retry loading the application.
          </p>
          <button
            onClick={reset}
            style={{
              minHeight: "44px",
              padding: "0.65rem 1.25rem",
              borderRadius: "9999px",
              border: 0,
              backgroundColor: "#2ee5c8",
              color: "#00382f",
              fontWeight: 600,
              cursor: "pointer",
            }}
            type="button"
          >
            Try Again
          </button>
        </main>
      </body>
    </html>
  );
}
