import { APP_NAME } from "@/shared/constants/app";
import { ValidationError } from "@/shared/utils/errors";

export type NodeEnvMode = "development" | "test" | "production";

export interface ServerEnv {
  nodeEnv: NodeEnvMode;
  appName: string;
}

const VALID_NODE_ENVS = new Set<NodeEnvMode>([
  "development",
  "test",
  "production",
]);

const MAX_APP_NAME_LENGTH = 80;

/**
 * Reads and validates server-only environment configuration without exposing raw process.env.
 */
export function getServerEnv(
  envSource: Record<string, string | undefined> = process.env
): ServerEnv {
  const rawNodeEnv = envSource.NODE_ENV ?? "development";
  if (!VALID_NODE_ENVS.has(rawNodeEnv as NodeEnvMode)) {
    throw new ValidationError("Invalid NODE_ENV configuration.", {
      code: "INVALID_ENV",
      field: "NODE_ENV",
    });
  }

  const rawAppName = envSource.APP_NAME;
  if (rawAppName === undefined) {
    return {
      nodeEnv: rawNodeEnv as NodeEnvMode,
      appName: APP_NAME,
    };
  }

  const trimmedAppName = rawAppName.trim();
  if (
    trimmedAppName.length === 0 ||
    trimmedAppName.length > MAX_APP_NAME_LENGTH
  ) {
    throw new ValidationError("Invalid APP_NAME configuration.", {
      code: "INVALID_ENV",
      field: "APP_NAME",
    });
  }

  return {
    nodeEnv: rawNodeEnv as NodeEnvMode,
    appName: trimmedAppName,
  };
}
