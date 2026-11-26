import type { CpcbStationSnapshot } from "@/backend/types/air-quality";

/**
 * Fixed deterministic reference clock for all P1-A tests (UTC).
 */
export const FIXED_NOW = new Date("2026-11-26T10:00:00.000Z");

/**
 * Valid CPCB data.gov.in API response shape (mocked, no real API key or network call).
 * Matches resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69 schema fields.
 */
export const MOCK_CPCB_API_RESPONSE = {
  total: 3,
  count: 3,
  limit: "100",
  offset: "0",
  records: [
    {
      id: "1",
      country: "India",
      state: "Delhi",
      city: "Delhi",
      station: "Mandir Marg, Delhi - DPCC",
      last_update: "2026-11-26T09:00:00.000Z",
      latitude: "28.636429",
      longitude: "77.201067",
      pollutant_id: "PM2.5",
      pollutant_min: "120",
      pollutant_max: "240",
      pollutant_avg: "184",
      pollutant_unit: "µg/m3",
    },
    {
      id: "2",
      country: "India",
      state: "Delhi",
      city: "Delhi",
      station: "Mandir Marg, Delhi - DPCC",
      last_update: "2026-11-26T09:00:00.000Z",
      latitude: "28.636429",
      longitude: "77.201067",
      pollutant_id: "PM10",
      pollutant_min: "210",
      pollutant_max: "320",
      pollutant_avg: 268,
      pollutant_unit: "µg/m3",
    },
    {
      id: "3",
      country: "India",
      state: "Delhi",
      city: "Delhi",
      station: "Mandir Marg, Delhi - DPCC",
      last_update: "2026-11-26T09:00:00.000Z",
      latitude: "28.636429",
      longitude: "77.201067",
      pollutant_id: "NO2",
      pollutant_min: "NA",
      pollutant_max: "NA",
      pollutant_avg: "NA",
      pollutant_unit: "µg/m3",
    },
  ],
};

/**
 * Synthetic unit-test station fixture WITH explicit CPCB-compliant averaging metadata.
 * Clearly labelled synthetic because resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69
 * does not supply averagingPeriodHours or hourlyCoverageCount natively.
 */
export function createSyntheticStationSnapshot(
  overrides: Partial<CpcbStationSnapshot> = {}
): CpcbStationSnapshot {
  return {
    station: "Synthetic Station A",
    city: "Delhi",
    state: "Delhi",
    country: "India",
    latitude: 28.636429,
    longitude: 77.201067,
    lastUpdateRaw: "2026-11-26T09:00:00.000Z",
    lastUpdateIso: "2026-11-26T09:00:00.000Z",
    officialAqi: null,
    pollutants: [
      {
        pollutantId: "PM2.5",
        value: 45,
        min: 30,
        max: 60,
        unit: "µg/m3",
        status: "available",
        valueSemantic: "verified_concentration",
        averagingPeriodHours: 24,
        hourlyCoverageCount: 20,
      },
      {
        pollutantId: "PM10",
        value: 100,
        min: 70,
        max: 130,
        unit: "µg/m3",
        status: "available",
        valueSemantic: "verified_concentration",
        averagingPeriodHours: 24,
        hourlyCoverageCount: 20,
      },
      {
        pollutantId: "NO2",
        value: 40,
        min: 20,
        max: 55,
        unit: "µg/m3",
        status: "available",
        valueSemantic: "verified_concentration",
        averagingPeriodHours: 24,
        hourlyCoverageCount: 18,
      },
    ],
    ...overrides,
  };
}
