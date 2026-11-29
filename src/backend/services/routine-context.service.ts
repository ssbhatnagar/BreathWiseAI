import { getAirQualityContext } from "@/backend/services/air-quality.service";
import type {
  AirQualityProviderPort,
  SensitiveGroupFlags,
} from "@/backend/types/air-quality";
import type { AirQualityResponse } from "@/shared/types/api";
import type {
  AirQualitySeverityTier,
  OnboardingStepKey,
  ProfileCompletenessSummary,
  RoutineAirQualityState,
  RoutineLocationContextSummary,
  SustainabilityInput,
} from "@/shared/types/routine";
import {
  validateDailyRoutineRequest,
  type ValidatedDailyRoutineRequest,
} from "@/shared/validators/routine.validator";

export interface AssembleRoutineContextOptions {
  now?: () => Date;
  provider?: AirQualityProviderPort;
}

export interface AssembledRoutineContext {
  locationContext: RoutineLocationContextSummary;
  airQuality: AirQualityResponse | null;
  airQualityState: RoutineAirQualityState;
  severityTier: AirQualitySeverityTier;
  sensitiveGroupFlags: Required<SensitiveGroupFlags>;
  profile: ValidatedDailyRoutineRequest["profile"];
  profileCompleteness: ProfileCompletenessSummary;
  sustainabilityInput?: SustainabilityInput;
}

function projectSensitiveGroupFlags(
  profile: ValidatedDailyRoutineRequest["profile"]
): Required<SensitiveGroupFlags> {
  const household = profile.household;
  if (!household || profile.skippedSteps.includes("household")) {
    return {
      hasChildren: false,
      hasSeniors: false,
      hasAsthma: false,
      hasCardiacOrAllergies: false,
    };
  }

  const sensitivities = new Set<string>(household.sensitivities ?? []);
  const members = household.members ?? [];
  for (const member of members) {
    for (const s of member.sensitivities ?? []) {
      sensitivities.add(s);
    }
  }

  const hasAsthma = sensitivities.has("Asthma / Sensitive Airways");
  const hasCardiacOrAllergies =
    sensitivities.has("Cardiac Sensitivity") ||
    sensitivities.has("Seasonal Allergies") ||
    sensitivities.has("Pregnancy Care");

  return {
    hasChildren:
      (household.childrenCount ?? 0) > 0 ||
      members.some((m) => m.ageGroup === "child"),
    hasSeniors:
      (household.seniorsCount ?? 0) > 0 ||
      members.some((m) => m.ageGroup === "senior"),
    hasAsthma,
    hasCardiacOrAllergies,
  };
}

function resolveAirQualityState(
  airQuality: AirQualityResponse | null
): RoutineAirQualityState {
  if (!airQuality) {
    return "MISSING_LOCATION";
  }
  if (
    airQuality.freshness === "UNAVAILABLE" ||
    (airQuality.aqi === null &&
      airQuality.aqiStatus !== "SEVERE_THRESHOLD_EXCEEDED")
  ) {
    return "UNAVAILABLE";
  }
  if (airQuality.freshness === "STALE") {
    return "STALE";
  }
  return "FRESH";
}

/**
 * Maps validated P1-A output to P1-C severity tiers without relying solely on category labels,
 * always handling SEVERE_THRESHOLD_EXCEEDED prior to checking null numeric AQI.
 */
function resolveSeverityTier(
  airQuality: AirQualityResponse | null
): AirQualitySeverityTier {
  if (!airQuality) {
    return "UNAVAILABLE";
  }
  if (airQuality.aqiStatus === "SEVERE_THRESHOLD_EXCEEDED") {
    return "SEVERE";
  }
  if (airQuality.freshness === "UNAVAILABLE" || airQuality.aqi === null) {
    return "UNAVAILABLE";
  }
  if (airQuality.aqi <= 50) return "GOOD";
  if (airQuality.aqi <= 100) return "SATISFACTORY";
  if (airQuality.aqi <= 200) return "MODERATE";
  if (airQuality.aqi <= 300) return "POOR";
  if (airQuality.aqi <= 400) return "VERY_POOR";
  return "SEVERE";
}

function computeProfileCompleteness(
  hasLocation: boolean,
  profile: ValidatedDailyRoutineRequest["profile"]
): ProfileCompletenessSummary {
  const skippedSet = new Set<OnboardingStepKey>(profile.skippedSteps);
  const confirmedDomains: OnboardingStepKey[] = [];

  if (hasLocation) {
    confirmedDomains.push("location");
  }
  if (profile.household && !skippedSet.has("household")) {
    confirmedDomains.push("household");
  }
  if (profile.home && !skippedSet.has("home")) {
    confirmedDomains.push("home");
  }
  if (
    (profile.routine || profile.sustainability) &&
    !skippedSet.has("routine")
  ) {
    confirmedDomains.push("routine");
  }

  const coreDomains: OnboardingStepKey[] = [
    "location",
    "household",
    "home",
    "routine",
  ];
  const missingDomains = coreDomains.filter(
    (domain) => !confirmedDomains.includes(domain) && !skippedSet.has(domain)
  );

  const confirmedCoreCount = coreDomains.filter((domain) =>
    confirmedDomains.includes(domain)
  ).length;

  let status: ProfileCompletenessSummary["status"] = "minimal";
  if (confirmedCoreCount === coreDomains.length) {
    status = "complete";
  } else if (confirmedCoreCount > 0 || skippedSet.size > 0) {
    status = "partial";
  }

  return {
    status,
    confirmedDomains,
    missingDomains,
    skippedSteps: [...profile.skippedSteps],
  };
}

/**
 * Validates request inputs, resolves live P1-A outdoor telemetry via getAirQualityContext,
 * projects confirmed household vulnerability flags, and builds sanitized P1-C context.
 */
export async function assembleRoutineContext(
  rawInput: unknown,
  options?: AssembleRoutineContextOptions
): Promise<AssembledRoutineContext> {
  const { location, profile, sustainabilityInput } =
    validateDailyRoutineRequest(rawInput);
  const sensitiveGroupFlags = projectSensitiveGroupFlags(profile);

  let airQuality: AirQualityResponse | null = null;
  if (location) {
    airQuality = await getAirQualityContext({
      latitude: location.latitude,
      longitude: location.longitude,
      ...(location.city ? { city: location.city } : {}),
      ...(location.state ? { state: location.state } : {}),
      sensitiveGroupFlags,
      ...(options?.now ? { now: options.now } : {}),
      ...(options?.provider ? { provider: options.provider } : {}),
    });
  }

  const locationContext: RoutineLocationContextSummary = location
    ? {
        hasLocation: true,
        source: location.source,
        granularity: location.granularity,
        city: location.city ?? airQuality?.station?.city ?? null,
        state: location.state ?? airQuality?.station?.state ?? null,
      }
    : {
        hasLocation: false,
        source: null,
        granularity: null,
        city: null,
        state: null,
      };

  return {
    locationContext,
    airQuality,
    airQualityState: resolveAirQualityState(airQuality),
    severityTier: resolveSeverityTier(airQuality),
    sensitiveGroupFlags,
    profile,
    profileCompleteness: computeProfileCompleteness(Boolean(location), profile),
    ...(sustainabilityInput ? { sustainabilityInput } : {}),
  };
}
