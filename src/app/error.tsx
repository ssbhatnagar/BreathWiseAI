"use client";

import { AppShell } from "@/frontend/components/layout/AppShell";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorBoundary({ reset }: ErrorBoundaryProps) {
  return (
    <AppShell badgeText="Recovery Mode" containerWidth="narrow">
      <StatusNotice
        actionLabel="Try Again"
        description="An unexpected error interrupted this view. Please retry or return later."
        onAction={reset}
        title="Unable to load this section"
        variant="error"
      />
    </AppShell>
  );
}
