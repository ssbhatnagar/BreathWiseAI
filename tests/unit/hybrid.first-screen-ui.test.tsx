import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { fetchOpenAqObservations } from "@/backend/providers/openaq.provider";
import { LocationOnboardingView } from "@/frontend/components/location/LocationOnboardingView";
import type { AirQualityResponse } from "@/shared/types/api";
import type { GpsUserLocation } from "@/shared/types/location";

const GPS_DELHI: GpsUserLocation = {
  source: "GPS",
  granularity: "PRECISE",
  latitude: 28.6139,
  longitude: 77.209,
  accuracyMeters: 20,
  city: "New Delhi",
  state: "Delhi",
};

const HYBRID_DELHI_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 270,
  aqiCategory: "Poor",
  aqiStatus: "CALCULATED",
  aqiMethod: "cpcb_subindex_aggregation",
  aqiSource: "CPCB (data.gov.in)",
  dominantPollutant: "PM2.5",
  station: {
    name: "Mandir Marg, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 2.6,
    latitude: 28.636429,
    longitude: 77.201067,
    observedAt: "2026-11-28T10:30:00.000Z",
  },
  pollutants: [
    {
      pollutantId: "PM2.5",
      value: 270,
      min: 68,
      max: 391,
      unit: null,
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
      source: "CPCB (data.gov.in)",
      observedAt: "2026-11-28T10:30:00.000Z",
      freshness: "FRESH",
      ageHours: 0.5,
      supplementaryConcentration: {
        value: 151,
        unit: "µg/m³",
        source: "OpenAQ v3",
        observedAt: "2026-11-28T04:15:00.000Z",
        freshness: "STALE",
        ageHours: 6.75,
        stationName: "Mandir Marg, New Delhi - DPCC",
      },
    },
    {
      pollutantId: "OZONE",
      value: 4.1,
      min: null,
      max: null,
      unit: "µg/m³",
      status: "available",
      valueSemantic: "verified_concentration",
      source: "OpenAQ v3",
      observedAt: "2026-11-28T04:15:00.000Z",
      freshness: "STALE",
      ageHours: 6.75,
      stationName: "Mandir Marg, New Delhi - DPCC",
    },
    {
      pollutantId: "NO2",
      value: 203,
      min: null,
      max: null,
      unit: "ppb",
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
      source: "OpenAQ v3",
      observedAt: "2026-11-28T04:15:00.000Z",
      freshness: "STALE",
      ageHours: 6.75,
    },
    {
      pollutantId: "NH3",
      value: null,
      min: null,
      max: null,
      unit: null,
      status: "unavailable",
      valueSemantic: "unverified_provider_snapshot",
      source: "CPCB (data.gov.in)",
      observedAt: "2026-11-28T10:30:00.000Z",
      freshness: "FRESH",
    },
  ],
  source: "CPCB (data.gov.in) + OpenAQ v3",
};

function makeGpsLocationOptions() {
  return {
    acquireGpsFn: jest.fn().mockResolvedValue({ ok: true, location: GPS_DELHI }),
    enrichGpsFn: jest.fn().mockResolvedValue({
      location: GPS_DELHI,
      resolutionStatus: "resolved" as const,
      metadata: { city: "New Delhi", state: "Delhi", district: "New Delhi" },
    }),
  };
}

describe("Hybrid Dual-Source First-Screen Rendering", () => {
  it("renders valid CPCB sub-index AQI alongside enriched OpenAQ concentration, per-pollutant sources, timestamps, and stale indicators cleanly", async () => {
    const fetchAqiFn = jest.fn().mockResolvedValue({
      ok: true,
      data: HYBRID_DELHI_AQI,
    });

    render(
      <LocationOnboardingView
        syncSession={false}
        locationOptions={makeGpsLocationOptions()}
        airQualityOptions={{
          fetchAqiFn,
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));

    await waitFor(
      () => {
        expect(screen.getAllByText("270").length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 4000 }
    );

    expect(screen.getByText("Poor")).toBeInTheDocument();
    expect(screen.getByText(/CPCB Sub-Index Aggregation/i)).toBeInTheDocument();
    expect(screen.getByText(/AQI Source:\s*CPCB \(data\.gov\.in\)/i)).toBeInTheDocument();
    expect(screen.getByText("Mandir Marg, Delhi - DPCC")).toBeInTheDocument();

    // Pollutant tiles display CPCB sub-index and enriched OpenAQ concentration with honest provenance & stale age
    expect(screen.getByText("CPCB Sub-Index (0–500)")).toBeInTheDocument();
    expect(screen.getByText(/Measured \(raw unit\)/i)).toBeInTheDocument();
    expect(screen.getByText("151 µg/m³")).toBeInTheDocument();
    expect(screen.getAllByText(/Stale \(6\.8h old\)/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText(/Source: CPCB \(data\.gov\.in\) \+ OpenAQ v3/i)).toBeInTheDocument();
  });

  it("renders OpenAQ-only fallback cleanly when CPCB is unavailable, without pretending measurements are current", async () => {
    const openAqFallback: AirQualityResponse = {
      status: "stale",
      freshness: "STALE",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      aqiSource: null,
      dominantPollutant: null,
      station: {
        name: "Mandir Marg, New Delhi - DPCC",
        city: "Delhi",
        state: "Delhi",
        distanceKm: 2.6,
        latitude: 28.636429,
        longitude: 77.201067,
        observedAt: "2026-11-28T04:15:00.000Z",
      },
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 151,
          min: null,
          max: null,
          unit: "µg/m³",
          status: "available",
          valueSemantic: "verified_concentration",
          source: "OpenAQ v3",
          observedAt: "2026-11-28T04:15:00.000Z",
          freshness: "STALE",
          ageHours: 6.8,
        },
      ],
      source: "OpenAQ v3",
      reason: "CPCB unavailable; showing latest verified OpenAQ station observations.",
    };

    render(
      <LocationOnboardingView
        syncSession={false}
        locationOptions={makeGpsLocationOptions()}
        airQualityOptions={{
          fetchAqiFn: jest.fn().mockResolvedValue({ ok: true, data: openAqFallback }),
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));

    await waitFor(() => {
      expect(screen.getByText("AQI Unavailable")).toBeInTheDocument();
    });

    expect(screen.getByText("151")).toBeInTheDocument();
    expect(screen.getByText("µg/m³")).toBeInTheDocument();
    expect(screen.getByText(/Stale \(6\.8h old\)/i)).toBeInTheDocument();
  });

  it("renders nearby OpenAQ measured concentration block separately when station differs from CPCB station", async () => {
    const withNearby: AirQualityResponse = {
      ...HYBRID_DELHI_AQI,
      nearbySupplementaryStation: {
        stationName: "Major Dhyan Chand Stadium, Delhi - DPCC",
        distanceKm: 2.83,
        observedAt: "2026-11-28T04:15:00.000Z",
        freshness: "STALE",
        ageHours: 6.8,
        source: "OpenAQ v3",
        pollutants: [
          {
            pollutantId: "PM2.5",
            value: 144,
            min: null,
            max: null,
            unit: "µg/m³",
            status: "available",
          },
        ],
      },
    };

    render(
      <LocationOnboardingView
        syncSession={false}
        locationOptions={makeGpsLocationOptions()}
        airQualityOptions={{
          fetchAqiFn: jest.fn().mockResolvedValue({ ok: true, data: withNearby }),
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));
    await waitFor(() => {
      expect(screen.getByTestId("nearby-openaq-supplementary")).toBeInTheDocument();
    });
    expect(screen.getByText("Major Dhyan Chand Stadium, Delhi - DPCC")).toBeInTheDocument();
    expect(screen.getByText("144")).toBeInTheDocument();
  });

  it("renders FRESH supplementary concentrations and handles missing timestamp/unit/value fields gracefully", async () => {
    const freshVariant: AirQualityResponse = {
      ...HYBRID_DELHI_AQI,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 270,
          min: 68,
          max: 391,
          unit: null,
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
          observedAt: null,
          freshness: "STALE",
          ageHours: 2.5,
          supplementaryConcentration: {
            value: 112,
            unit: "µg/m³",
            source: "OpenAQ v3",
            observedAt: "2026-11-28T10:15:00.000Z",
            freshness: "FRESH",
            ageHours: 0.75,
            stationName: "Mandir Marg, New Delhi - DPCC",
          },
        },
      ],
      nearbySupplementaryStation: {
        stationName: "Pusa, Delhi - DPCC",
        distanceKm: 6.77,
        observedAt: "2026-11-28T10:15:00.000Z",
        freshness: "FRESH",
        ageHours: 0.8,
        source: "OpenAQ v3",
        pollutants: [
          {
            pollutantId: "PM10",
            value: null,
            min: null,
            max: null,
            unit: null,
            status: "unavailable",
          },
        ],
      },
    };

    render(
      <LocationOnboardingView
        syncSession={false}
        locationOptions={makeGpsLocationOptions()}
        airQualityOptions={{
          fetchAqiFn: jest.fn().mockResolvedValue({ ok: true, data: freshVariant }),
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));
    await waitFor(() => {
      expect(screen.getByText("Pusa, Delhi - DPCC")).toBeInTheDocument();
    });
    expect(screen.getByText("112 µg/m³")).toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });

  it("refuses OpenAQ client-side execution safely in browser jsdom environment", async () => {
    const res = await fetchOpenAqObservations({ latitude: 28.6139, longitude: 77.209 });
    expect(res.status).toBe("error");
    expect(res.reason).toMatch(/server/i);
  });
});
