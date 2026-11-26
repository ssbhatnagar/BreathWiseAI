import { getServerEnv } from "@/backend/validators/env";
import type { HealthStatusData } from "@/shared/types/api";

/**
 * Builds the server health-check payload for Foundation readiness verification.
 */
export function getHealthStatus(): HealthStatusData {
  const { appName } = getServerEnv();
  return {
    status: "ok",
    service: appName,
    timestamp: new Date().toISOString(),
  };
}
