import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LocationOnboardingPage from "@/app/onboarding/location/page";
import { LocationOnboardingView } from "@/frontend/components/location/LocationOnboardingView";
import type { AirQualityResponse } from "@/shared/types/api";
import type {
  CitySearchCandidate,
  GpsUserLocation,
  ManualUserLocation,
} from "@/shared/types/location";

const GPS_DELHI: GpsUserLocation = {
  source: "GPS",
  granularity: "PRECISE",
  latitude: 28.6139,
  longitude: 77.209,
  accuracyMeters: 20,
};

const ENRICHED_GPS_DELHI: GpsUserLocation = {
  ...GPS_DELHI,
  city: "New Delhi",
  state: "Delhi",
};

const PUNE_CANDIDATE: CitySearchCandidate = {
  eLoc: "PU1234",
  cityName: "Pune",
  district: "Pune",
  state: "Maharashtra",
  displayAddress: "Pune, Maharashtra",
  source: "manual",
};

const MANUAL_PUNE: ManualUserLocation = {
  source: "MANUAL",
  granularity: "CITY",
  latitude: 18.5204,
  longitude: 73.8567,
  accuracyMeters: null,
  city: "Pune",
  state: "Maharashtra",
  country: "India",
};

const FRESH_DELHI_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 162,
  aqiCategory: "Moderately Polluted",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  dominantPollutant: "PM2.5",
  station: {
    name: "Mandir Marg, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 2.5,
    latitude: 28.6364,
    longitude: 77.201,
    observedAt: "2026-11-26T20:00:00.000Z",
  },
  pollutants: [
    {
      pollutantId: "PM2.5",
      value: 156,
      min: 110,
      max: 195,
      unit: "ug/m3",
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
    },
    {
      pollutantId: "PM10",
      value: 210,
      min: 160,
      max: 245,
      unit: "ug/m3",
      status: "available",
    },
  ],
  source: "CPCB (data.gov.in)",
};

const FRESH_PUNE_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 88,
  aqiCategory: "Satisfactory",
  aqiStatus: "CALCULATED",
  aqiMethod: "calculated_cpcb_breakpoints",
  dominantPollutant: "PM10",
  station: {
    name: "Karve Road, Pune - MPCB",
    city: "Pune",
    state: "Maharashtra",
    distanceKm: 4.1,
    latitude: 18.5,
    longitude: 73.81,
    observedAt: "2026-11-26T20:15:00.000Z",
  },
  pollutants: [
    {
      pollutantId: "PM10",
      value: 84,
      min: 70,
      max: 98,
      unit: "ug/m3",
      status: "available",
    },
  ],
  source: "CPCB (data.gov.in)",
};

describe("B6.5: LocationOnboardingView (Stitch Screen 2 Responsive UI)", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("renders initial state without auto-triggering GPS and without fake placeholder AQI data", () => {
    const acquireGpsFn = jest.fn();

    render(
      <LocationOnboardingView
        locationOptions={{ acquireGpsFn }}
        airQualityOptions={{ autoRefreshEnabled: false }}
      />
    );

    expect(acquireGpsFn).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: /location.*air quality|set your location/i })
    ).toBeInTheDocument();
    const progressGroup = screen.getByLabelText(/onboarding progress: step 1 of 5/i);
    expect(progressGroup).toBeInTheDocument();
    expect(screen.getByText(/step 1 of 5/i)).toBeInTheDocument();
    expect(progressGroup.querySelectorAll('[class*="stepDot"]')).toHaveLength(5);
    expect(
      screen.getByRole("button", { name: /use current gps location/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /search indian city/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue/i })).toBeDisabled();
    expect(screen.getByText(/choose gps or search a city/i)).toBeInTheDocument();
    expect(screen.queryByText(/Stations Syncing/i)).not.toBeInTheDocument();
  });

  it("completes explicit GPS flow -> metadata enrichment -> P1-A outdoor AQI -> Continue", async () => {
    const onContinue = jest.fn();
    const acquireGpsFn = jest.fn().mockResolvedValue({
      ok: true,
      location: GPS_DELHI,
    });
    const enrichGpsFn = jest.fn().mockResolvedValue({
      location: ENRICHED_GPS_DELHI,
      resolutionStatus: "resolved",
      metadata: {
        city: "New Delhi",
        state: "Delhi",
        district: "New Delhi",
      },
    });
    const fetchAqiFn = jest.fn().mockResolvedValue({
      ok: true,
      data: FRESH_DELHI_AQI,
    });

    render(
      <LocationOnboardingView
        onContinue={onContinue}
        locationOptions={{ acquireGpsFn, enrichGpsFn }}
        airQualityOptions={{ fetchAqiFn, autoRefreshEnabled: false }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));

    await waitFor(() => {
      expect(screen.getByText("162")).toBeInTheDocument();
      expect(screen.getByText(/New Delhi, Delhi/i)).toBeInTheDocument();
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Device GPS Location")).toBeInTheDocument();
    expect(screen.getByText(/New Delhi, Delhi/i)).toBeInTheDocument();
    expect(screen.getByText(/±20 m/i)).toBeInTheDocument();
    expect(screen.getByText("Mandir Marg, Delhi - DPCC")).toBeInTheDocument();
    expect(screen.getByText(/Distance from device GPS/i)).toBeInTheDocument();
    expect(screen.getByText("2.50 km")).toBeInTheDocument();
    expect(screen.getByText("Moderately Polluted")).toBeInTheDocument();
    expect(
      screen.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "india-gate");

    const continueBtn = screen.getByRole("button", { name: /continue/i });
    expect(continueBtn).toBeEnabled();
    fireEvent.click(continueBtn);

    expect(onContinue).toHaveBeenCalledWith({
      location: ENRICHED_GPS_DELHI,
      airQuality: FRESH_DELHI_AQI,
    });
  });

  it("supports manual city combobox keyboard navigation, GeoNames resolution, source distinction, and attribution", async () => {
    jest.useFakeTimers();
    const mumbaiCandidate: CitySearchCandidate = {
      eLoc: "MU1234",
      cityName: "Mumbai",
      state: "Maharashtra",
      source: "manual",
    };
    const searchCitiesFn = jest.fn().mockResolvedValue({
      status: "ok",
      candidates: [PUNE_CANDIDATE, mumbaiCandidate],
    });
    const resolveManualCityFn = jest.fn().mockResolvedValue({
      ok: true,
      location: MANUAL_PUNE,
      data: {
        location: MANUAL_PUNE,
        provider: "GeoNames",
        attributionRequired: true,
        attributionName: "GeoNames",
        attributionUrl: "https://www.geonames.org/",
      },
    });
    let resolveRefresh!: (v: { ok: true; data: AirQualityResponse }) => void;
    const fetchAqiFn = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        data: FRESH_PUNE_AQI,
      })
      .mockImplementationOnce(
        () =>
          new Promise<{ ok: true; data: AirQualityResponse }>((resolve) => {
            resolveRefresh = resolve;
          })
      );

    render(
      <LocationOnboardingView
        locationOptions={{ searchCitiesFn, resolveManualCityFn, debounceMs: 50 }}
        airQualityOptions={{ fetchAqiFn, autoRefreshEnabled: false }}
      />
    );

    const combobox = screen.getByRole("combobox", { name: /search indian city/i });
    fireEvent.change(combobox, { target: { value: "Pu" } });

    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    jest.useRealTimers();

    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Pune/i })).toBeInTheDocument()
    );

    // Move through 2 options and wrap around cleanly
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "ArrowUp" });
    fireEvent.keyDown(combobox, { key: "ArrowUp" });
    fireEvent.keyDown(combobox, { key: "Enter" });

    await waitFor(() => expect(screen.getByText("88")).toBeInTheDocument());
    expect(screen.getByText("City Reference Point (GeoNames)")).toBeInTheDocument();
    expect(
      screen.getByText(/Distance from selected city reference point/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Karve Road, Pune - MPCB")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /GeoNames/i })).toHaveAttribute(
      "href",
      "https://www.geonames.org/"
    );

    // Refresh preserves visible reading and announces refreshing state
    fireEvent.click(screen.getByRole("button", { name: /refresh aqi/i }));
    expect(screen.getByText(/Refreshing live CPCB reading/i)).toBeInTheDocument();
    await act(async () => {
      resolveRefresh({ ok: true, data: FRESH_PUNE_AQI });
    });
  });

  it("preserves active GPS location if manual switch fails and updates AQI when manual switch succeeds", async () => {
    const acquireGpsFn = jest.fn().mockResolvedValue({
      ok: true,
      location: ENRICHED_GPS_DELHI,
    });
    const enrichGpsFn = jest.fn().mockResolvedValue({
      location: ENRICHED_GPS_DELHI,
      resolutionStatus: "resolved",
      metadata: { city: "New Delhi", state: "Delhi" },
    });
    const searchCitiesFn = jest.fn().mockResolvedValue({
      status: "ok",
      candidates: [PUNE_CANDIDATE],
    });
    const resolveManualCityFn = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        reason: "GeoNames temporarily unreachable.",
      })
      .mockResolvedValueOnce({
        ok: true,
        location: MANUAL_PUNE,
        data: {
          location: MANUAL_PUNE,
          provider: "GeoNames",
          attributionRequired: true,
          attributionName: "GeoNames",
          attributionUrl: "https://www.geonames.org/",
        },
      });
    const fetchAqiFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, data: FRESH_DELHI_AQI })
      .mockResolvedValueOnce({ ok: true, data: FRESH_PUNE_AQI });

    render(
      <LocationOnboardingView
        locationOptions={{
          acquireGpsFn,
          enrichGpsFn,
          searchCitiesFn,
          resolveManualCityFn,
          debounceMs: 0,
        }}
        airQualityOptions={{ fetchAqiFn, autoRefreshEnabled: false }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));
    await waitFor(() => expect(screen.getByText("162")).toBeInTheDocument());

    const combobox = screen.getByRole("combobox", { name: /search indian city/i });
    fireEvent.change(combobox, { target: { value: "Pune" } });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Pune/i })).toBeInTheDocument()
    );

    // 1st click fails -> active GPS & Delhi AQI preserved + manual error shown
    fireEvent.click(screen.getByRole("option", { name: /Pune/i }));
    await waitFor(() =>
      expect(screen.getByText("GeoNames temporarily unreachable.")).toBeInTheDocument()
    );
    expect(screen.getByText("Device GPS Location")).toBeInTheDocument();
    expect(screen.getByText("162")).toBeInTheDocument();

    // Re-type and pick again -> succeeds -> switches cleanly to Pune AQI
    fireEvent.change(combobox, { target: { value: "Pun" } });
    fireEvent.change(combobox, { target: { value: "Pune" } });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Pune/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("option", { name: /Pune/i }));
    await waitFor(() => expect(screen.getByText("88")).toBeInTheDocument());
    expect(screen.getByText("City Reference Point (GeoNames)")).toBeInTheDocument();
    expect(screen.queryByText("162")).not.toBeInTheDocument();
  });

  it("renders stale, unavailable (preserving pollutants), no_station, and retryable network/provider error states cleanly", async () => {
    const staleAqi: AirQualityResponse = {
      ...FRESH_DELHI_AQI,
      status: "stale",
      freshness: "STALE",
      reason: "Observation is 2.4 hours old.",
    };
    const unavailableAqi: AirQualityResponse = {
      status: "unavailable",
      freshness: "FRESH",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      station: FRESH_DELHI_AQI.station,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 92,
          min: 70,
          max: 110,
          unit: "ug/m3",
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
        },
        {
          pollutantId: "NO2",
          value: null,
          min: null,
          max: null,
          unit: null,
          status: "unavailable",
        },
      ],
      source: "CPCB (data.gov.in)",
      reason: "Official CPCB AQI missing and pollutant units unverified.",
    };
    const noStationAqi: AirQualityResponse = {
      status: "unavailable",
      freshness: "UNAVAILABLE",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      station: null,
      pollutants: [],
      source: "CPCB (data.gov.in)",
      reason: "No eligible CPCB monitoring station found within 25 km.",
    };

    const acquireGpsFn = jest.fn().mockResolvedValue({
      ok: true,
      location: ENRICHED_GPS_DELHI,
    });
    const enrichGpsFn = jest.fn().mockResolvedValue({
      location: ENRICHED_GPS_DELHI,
      resolutionStatus: "resolved",
      metadata: { city: "New Delhi", state: "Delhi" },
    });
    const fetchAqiFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, kind: "network_error", reason: "Network offline" })
      .mockResolvedValueOnce({ ok: false, kind: "provider_error", reason: "CPCB timeout" })
      .mockResolvedValueOnce({ ok: true, data: staleAqi })
      .mockResolvedValueOnce({ ok: true, data: unavailableAqi })
      .mockResolvedValueOnce({ ok: true, data: noStationAqi });

    render(
      <LocationOnboardingView
        locationOptions={{ acquireGpsFn, enrichGpsFn }}
        airQualityOptions={{ fetchAqiFn, autoRefreshEnabled: false }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));

    // 1. Network error -> Retry CTA
    await waitFor(() => expect(screen.getByText("Network offline")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /retry aqi check/i }));

    // 2. Provider error -> Retry CTA
    await waitFor(() => expect(screen.getByText("CPCB timeout")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /retry aqi check/i }));

    // 3. Stale -> STALE warning + Refresh AQI
    await waitFor(() => expect(screen.getByText(/STALE READING/i)).toBeInTheDocument());
    expect(screen.getByText("Observation is 2.4 hours old.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /refresh aqi/i }));

    // 4. Unavailable AQI with preserved pollutants
    await waitFor(() => expect(screen.getByText(/AQI Unavailable/i)).toBeInTheDocument());
    expect(
      screen.getByText("Official CPCB AQI missing and pollutant units unverified.")
    ).toBeInTheDocument();
    expect(screen.getByText("92")).toBeInTheDocument();
    expect(screen.getByText("NO2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /refresh aqi/i }));

    // 5. No station within 25 km
    await waitFor(() =>
      expect(
        screen.getByText("No eligible CPCB monitoring station found within 25 km.")
      ).toBeInTheDocument()
    );
  });

  it("handles GPS failure and combobox search errors/validation/escape/clear cleanly", async () => {
    const acquireGpsFn = jest.fn().mockResolvedValue({
      ok: false,
      error: {
        code: "PERMISSION_DENIED",
        message: "Location permission was denied.",
      },
    });
    const searchCitiesFn = jest
      .fn()
      .mockResolvedValueOnce({
        status: "unavailable",
        candidates: [],
        reason: "Mappls service unavailable.",
      })
      .mockResolvedValueOnce({
        status: "empty",
        candidates: [],
      });

    render(
      <LocationOnboardingView
        locationOptions={{ acquireGpsFn, searchCitiesFn, debounceMs: 0 }}
        airQualityOptions={{ autoRefreshEnabled: false }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));
    await waitFor(() =>
      expect(screen.getByText("Location permission was denied.")).toBeInTheDocument()
    );

    const combobox = screen.getByRole("combobox", { name: /search indian city/i });
    fireEvent.change(combobox, { target: { value: "P" } });
    expect(screen.getByText(/at least 2 characters/i)).toBeInTheDocument();

    fireEvent.change(combobox, { target: { value: "Pune" } });
    await waitFor(() =>
      expect(screen.getByText("Mappls service unavailable.")).toBeInTheDocument()
    );

    const clearBtn = screen.getByRole("button", { name: /clear city search/i });
    fireEvent.click(clearBtn);
    expect(combobox).toHaveValue("");

    fireEvent.change(combobox, { target: { value: "Zzz" } });
    await waitFor(() =>
      expect(screen.getByText(/no matching indian cities found/i)).toBeInTheDocument()
    );
  });

  it("renders unsupported browser fallback, combobox ArrowUp/Escape, GPS retry, and page route wrapper cleanly", async () => {
    const acquireGpsFn = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "TIMEOUT", message: "GPS timed out." },
      })
      .mockResolvedValueOnce({
        ok: true,
        location: { ...GPS_DELHI, city: "Delhi" },
      });
    const searchCitiesFn = jest.fn().mockResolvedValue({
      status: "ok",
      candidates: [PUNE_CANDIDATE],
    });

    const { rerender } = render(
      <LocationOnboardingView
        locationOptions={{
          acquisitionOptions: { geolocation: null },
          searchCitiesFn,
          debounceMs: 0,
        }}
        airQualityOptions={{ autoRefreshEnabled: false }}
      />
    );

    expect(
      screen.getByText(/browser geolocation is unavailable/i)
    ).toBeInTheDocument();

    const combobox = screen.getByRole("combobox", { name: /search indian city/i });
    fireEvent.change(combobox, { target: { value: "Pune" } });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Pune/i })).toBeInTheDocument()
    );

    fireEvent.mouseEnter(screen.getByRole("option", { name: /Pune/i }));
    fireEvent.keyDown(combobox, { key: "ArrowUp" });
    fireEvent.keyDown(combobox, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.keyDown(combobox, { key: "ArrowDown" });

    // Retry GPS flow + unenriched city-only GPS fallback + Continue without callback + App Router page
    rerender(
      <LocationOnboardingView
        locationOptions={{
          acquireGpsFn,
          enrichGpsFn: async (loc) => ({
            location: loc,
            resolutionStatus: "unavailable",
            metadata: null,
          }),
        }}
        airQualityOptions={{
          fetchAqiFn: async () => ({
            ok: true,
            data: {
              ...FRESH_DELHI_AQI,
              aqiMethod: null,
            },
          }),
          autoRefreshEnabled: false,
        }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));
    await waitFor(() => expect(screen.getByText("GPS timed out.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /try gps again/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Delhi" })).toBeInTheDocument();
      expect(screen.getByText("162")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByText(/Location confirmed: Delhi\./i)).toBeInTheDocument();

    rerender(
      <LocationOnboardingView
        locationOptions={{
          acquireGpsFn: async () => ({
            ok: true,
            location: { ...GPS_DELHI, latitude: 28.62, city: "Noida" },
          }),
          enrichGpsFn: async (loc) => ({
            location: loc,
            resolutionStatus: "unavailable",
            metadata: null,
          }),
        }}
        airQualityOptions={{
          fetchAqiFn: async () => ({
            ok: true,
            data: {
              ...FRESH_DELHI_AQI,
              aqiCategory: null,
              aqiMethod: null,
              dominantPollutant: null,
              pollutants: [],
              station: {
                ...FRESH_DELHI_AQI.station!,
                observedAt: "raw-unparsed-time",
              },
            },
          }),
          autoRefreshEnabled: false,
        }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));
    await waitFor(() =>
      expect(screen.getByText("Observed: raw-unparsed-time")).toBeInTheDocument()
    );
    expect(screen.getByText("Reported")).toBeInTheDocument();

    rerender(<LocationOnboardingPage />);
    expect(screen.getByRole("heading", { name: /set your location/i })).toBeInTheDocument();
    expect(screen.getByText(/step 1 of 5/i)).toBeInTheDocument();
  });

  it("renders honest AQI Unavailable state with station, observed timestamp, unitless snapshot disclosure, and CPCB source", async () => {
    const acquireGpsFn = jest.fn().mockResolvedValue({
      ok: true,
      location: ENRICHED_GPS_DELHI,
    });
    const enrichGpsFn = jest.fn().mockResolvedValue({
      location: ENRICHED_GPS_DELHI,
      resolutionStatus: "resolved",
      metadata: { city: "New Delhi", state: "Delhi" },
    });
    const unverifiedSnapshotAqi: AirQualityResponse = {
      status: "fresh",
      freshness: "FRESH",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      station: {
        name: "Shastri Nagar, Jaipur - RSPCB",
        city: "Jaipur",
        state: "Rajasthan",
        distanceKm: 2.1,
        latitude: 26.9502929,
        longitude: 75.730943,
        observedAt: "2026-11-28T08:30:00.000Z",
      },
      pollutants: [
        {
          pollutantId: "CO",
          value: 55,
          min: 28,
          max: 101,
          unit: null,
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
        },
        {
          pollutantId: "PM2.5",
          value: 142,
          min: 77,
          max: 270,
          unit: null,
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
        },
      ],
      source: "CPCB (data.gov.in)",
      reason: "Insufficient CPCB methodology-compliant pollutant inputs to compute overall AQI.",
    };

    const fetchAqiFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, data: unverifiedSnapshotAqi })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...unverifiedSnapshotAqi,
          reason: undefined,
        },
      });

    render(
      <LocationOnboardingView
        locationOptions={{ acquireGpsFn, enrichGpsFn }}
        airQualityOptions={{
          fetchAqiFn,
          autoRefreshEnabled: false,
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /use current gps location/i }));

    await waitFor(() =>
      expect(screen.getByText(/AQI Unavailable/i)).toBeInTheDocument()
    );
    expect(
      screen.getByText(
        "Insufficient CPCB methodology-compliant pollutant inputs to compute overall AQI."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/pollutant snapshot figures are not an overall AQI score/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Shastri Nagar, Jaipur - RSPCB")).toBeInTheDocument();
    expect(screen.getByText(/Observed: .* IST/i)).toBeInTheDocument();
    expect(
      screen.getAllByText("Unverified snapshot (unit omitted)")
    ).toHaveLength(2);
    expect(screen.getByText(/Source: CPCB \(data\.gov\.in\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /refresh aqi/i }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "Official CPCB overall AQI could not be verified for this station snapshot."
        )
      ).toBeInTheDocument()
    );
  });
});
