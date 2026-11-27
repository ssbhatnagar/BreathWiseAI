import { act, renderHook, waitFor } from "@testing-library/react";
import {
  AQI_AUTO_REFRESH_INTERVAL_MS,
  useOutdoorAirQuality,
} from "@/frontend/hooks/useOutdoorAirQuality";
import { fetchOutdoorAirQuality } from "@/frontend/services/outdoor-air-quality.client";
import type { AirQualityResponse } from "@/shared/types/api";
import type { GpsUserLocation, ManualUserLocation } from "@/shared/types/location";

const GPS_DELHI: GpsUserLocation = {
  source: "GPS",
  granularity: "PRECISE",
  latitude: 28.6139,
  longitude: 77.209,
  accuracyMeters: 20,
  city: "New Delhi",
  state: "Delhi",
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

const FRESH_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 156,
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
      min: 120,
      max: 190,
      unit: "ug/m3",
      status: "available",
    },
  ],
  source: "CPCB (data.gov.in)",
};

const STALE_AQI: AirQualityResponse = {
  ...FRESH_AQI,
  status: "stale",
  freshness: "STALE",
  reason: "Observation is between 2 and 3 hours old.",
};

const UNAVAILABLE_WITH_POLLUTANTS: AirQualityResponse = {
  status: "unavailable",
  freshness: "FRESH",
  aqi: null,
  aqiCategory: null,
  aqiStatus: "UNAVAILABLE",
  aqiMethod: null,
  dominantPollutant: null,
  station: FRESH_AQI.station,
  pollutants: FRESH_AQI.pollutants,
  source: "CPCB (data.gov.in)",
  reason: "Official CPCB AQI missing and pollutant inputs unverified.",
};

const NO_STATION_AQI: AirQualityResponse = {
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

function makeMockResponse(payload: unknown, status = 200, rejectJson = false): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: rejectJson
      ? jest.fn().mockRejectedValue(new Error("Invalid JSON"))
      : jest.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

describe("B6.3 & B6.4: Outdoor AQI Client, State Machine & 15-Min Auto-Refresh", () => {
  const originalVisibilityState = Object.getOwnPropertyDescriptor(
    document,
    "visibilityState"
  );

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    if (originalVisibilityState) {
      Object.defineProperty(document, "visibilityState", originalVisibilityState);
    }
  });

  function setVisibility(state: DocumentVisibilityState) {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: state,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  it("fetchOutdoorAirQuality classifies success, network timeout/error, provider error, and abort cleanly", async () => {
    jest.useFakeTimers();

    const okFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse({ ok: true, data: FRESH_AQI })) as unknown as typeof fetch;
    expect(await fetchOutdoorAirQuality(GPS_DELHI, { fetchImpl: okFetch })).toEqual({
      ok: true,
      data: FRESH_AQI,
    });

    const providerErrFetch = jest.fn().mockResolvedValue(
      makeMockResponse({ ok: false, error: { code: "CPCB_TIMEOUT", message: "CPCB timed out" } }, 504)
    ) as unknown as typeof fetch;
    expect(
      await fetchOutdoorAirQuality(MANUAL_PUNE, { fetchImpl: providerErrFetch })
    ).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "CPCB timed out",
    });

    const netErrFetch = jest
      .fn()
      .mockRejectedValue(new Error("Offline")) as unknown as typeof fetch;
    expect(
      await fetchOutdoorAirQuality(GPS_DELHI, { fetchImpl: netErrFetch })
    ).toEqual({
      ok: false,
      kind: "network_error",
      reason: "Unable to connect to air-quality service.",
    });

    const abortFetch = jest.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_res, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    ) as unknown as typeof fetch;
    const timeoutPromise = fetchOutdoorAirQuality(GPS_DELHI, {
      fetchImpl: abortFetch,
      timeoutMs: 100,
    });
    jest.advanceTimersByTime(100);
    expect(await timeoutPromise).toEqual({
      ok: false,
      kind: "network_error",
      reason: "Air-quality request timed out.",
    });

    const preAborted = new AbortController();
    preAborted.abort();
    expect(
      await fetchOutdoorAirQuality(GPS_DELHI, {
        fetchImpl: okFetch,
        signal: preAborted.signal,
      })
    ).toEqual({
      ok: false,
      kind: "aborted",
      reason: "Air-quality lookup cancelled.",
    });

    const externalAbortController = new AbortController();
    const extAbortPromise = fetchOutdoorAirQuality(GPS_DELHI, {
      fetchImpl: abortFetch,
      signal: externalAbortController.signal,
    });
    externalAbortController.abort();
    expect(await extAbortPromise).toEqual({
      ok: false,
      kind: "aborted",
      reason: "Air-quality lookup cancelled.",
    });

    const badJsonFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse(null, 200, true)) as unknown as typeof fetch;
    expect(
      await fetchOutdoorAirQuality(GPS_DELHI, { fetchImpl: badJsonFetch })
    ).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "Air-quality service returned an unreadable response.",
    });

    const badShapeFetch = jest
      .fn()
      .mockResolvedValue(
        makeMockResponse({ ok: true, data: { status: "unknown" } }, 200)
      ) as unknown as typeof fetch;
    expect(
      await fetchOutdoorAirQuality(GPS_DELHI, { fetchImpl: badShapeFetch })
    ).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "Air-quality response payload was malformed.",
    });

    const nullPayloadFetch = jest
      .fn()
      .mockResolvedValue(
        makeMockResponse({ ok: true, data: null }, 200)
      ) as unknown as typeof fetch;
    expect(
      await fetchOutdoorAirQuality(GPS_DELHI, { fetchImpl: nullPayloadFetch })
    ).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "Air-quality response payload was malformed.",
    });

    const fallbackErrFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse({ ok: false }, 502)) as unknown as typeof fetch;
    expect(
      await fetchOutdoorAirQuality(GPS_DELHI, { fetchImpl: fallbackErrFetch })
    ).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "Air-quality service is temporarily unavailable.",
    });
  });

  it("manages initial, loading, fresh, stale, unavailable (preserving pollutants), no_station, network_error, provider_error, and refreshing states", async () => {
    const fetchAqiFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, data: FRESH_AQI })
      .mockResolvedValueOnce({ ok: true, data: STALE_AQI })
      .mockResolvedValueOnce({ ok: true, data: UNAVAILABLE_WITH_POLLUTANTS })
      .mockResolvedValueOnce({ ok: true, data: NO_STATION_AQI })
      .mockResolvedValueOnce({
        ok: false,
        kind: "network_error",
        reason: "Network down",
      })
      .mockResolvedValueOnce({
        ok: false,
        kind: "provider_error",
        reason: "CPCB unavailable",
      });

    const { result, rerender } = renderHook(
      ({ loc }: { loc: GpsUserLocation | ManualUserLocation | null }) =>
        useOutdoorAirQuality(loc, { fetchAqiFn, autoRefreshEnabled: false }),
      {
        initialProps: {
          loc: null as GpsUserLocation | ManualUserLocation | null,
        },
      }
    );

    expect(result.current.aqiState).toBe("initial");
    expect(result.current.data).toBeNull();

    // Load fresh
    rerender({ loc: GPS_DELHI });
    await waitFor(() => expect(result.current.aqiState).toBe("fresh"));
    expect(result.current.data?.aqi).toBe(156);

    // Refresh -> stale
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.aqiState).toBe("stale");
    expect(result.current.data?.freshness).toBe("STALE");

    // Refresh -> unavailable AQI with pollutants preserved
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.aqiState).toBe("unavailable");
    expect(result.current.data?.aqi).toBeNull();
    expect(result.current.data?.pollutants).toHaveLength(1);

    // Refresh -> no station within 25 km
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.aqiState).toBe("no_station");

    // Network error
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.aqiState).toBe("network_error");
    expect(result.current.errorReason).toBe("Network down");

    // Provider error
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.aqiState).toBe("provider_error");
    expect(result.current.errorReason).toBe("CPCB unavailable");
  });

  it("aborts and ignores outdated AQI responses when location changes and blocks duplicate concurrent requests", async () => {
    const signals: AbortSignal[] = [];
    let resolveDelhi!: (v: { ok: true; data: AirQualityResponse }) => void;
    let resolvePune!: (v: { ok: true; data: AirQualityResponse }) => void;

    const puneAqi: AirQualityResponse = {
      ...FRESH_AQI,
      aqi: 82,
      aqiCategory: "Satisfactory",
      station: {
        name: "Karve Road, Pune - MPCB",
        city: "Pune",
        state: "Maharashtra",
        distanceKm: 4.1,
        latitude: 18.5,
        longitude: 73.81,
        observedAt: "2026-11-26T20:00:00.000Z",
      },
    };

    const fetchAqiFn = jest.fn(
      (loc: GpsUserLocation | ManualUserLocation, opts?: { signal?: AbortSignal }) => {
        if (opts?.signal) signals.push(opts.signal);
        if (loc.city === "New Delhi") {
          return new Promise<{ ok: true; data: AirQualityResponse }>((r) => {
            resolveDelhi = r;
          });
        }
        return new Promise<{ ok: true; data: AirQualityResponse }>((r) => {
          resolvePune = r;
        });
      }
    );

    const { result, rerender } = renderHook(
      ({ loc }: { loc: GpsUserLocation | ManualUserLocation }) =>
        useOutdoorAirQuality(loc, { fetchAqiFn, autoRefreshEnabled: false }),
      {
        initialProps: {
          loc: GPS_DELHI as GpsUserLocation | ManualUserLocation,
        },
      }
    );

    expect(result.current.aqiState).toBe("loading");
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);

    // Duplicate manual refresh while already loading is ignored
    act(() => {
      void result.current.refresh();
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);

    // Switch location -> cancels Delhi signal and starts Pune lookup
    rerender({ loc: MANUAL_PUNE });
    expect(signals[0].aborted).toBe(true);
    expect(fetchAqiFn).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolvePune({ ok: true, data: puneAqi });
    });
    expect(result.current.data?.station?.city).toBe("Pune");
    expect(result.current.data?.aqi).toBe(82);

    // Delayed Delhi response arrives late -> ignored completely
    await act(async () => {
      resolveDelhi({ ok: true, data: FRESH_AQI });
    });
    expect(result.current.data?.station?.city).toBe("Pune");
    expect(result.current.data?.aqi).toBe(82);
  });

  it("refreshes automatically every 15 minutes only while mounted and visible, pausing when hidden", async () => {
    jest.useFakeTimers();
    setVisibility("visible");
    const fetchAqiFn = jest.fn().mockResolvedValue({ ok: true, data: FRESH_AQI });

    const { unmount } = renderHook(() =>
      useOutdoorAirQuality(GPS_DELHI, { fetchAqiFn })
    );

    expect(AQI_AUTO_REFRESH_INTERVAL_MS).toBe(15 * 60 * 1000);
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);

    // Advance 15 minutes while visible -> triggers 1 refresh
    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS);
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(2);

    // Hide page -> timer pauses and does NOT fire during hidden period
    act(() => {
      setVisibility("hidden");
    });
    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS * 2);
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(2);

    // Unmount -> never fires again
    unmount();
    await act(async () => {
      setVisibility("visible");
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS * 2);
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(2);
  });

  it("handles refreshing indicator with existing data, thrown fetch errors, aborted lookups, null refresh, and hidden-to-visible transitions", async () => {
    jest.useFakeTimers();
    setVisibility("hidden");

    let resolveRefresh!: (v: { ok: false; kind: "aborted"; reason: string }) => void;
    const fetchAqiFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, data: FRESH_AQI })
      .mockImplementationOnce(
        () =>
          new Promise<{ ok: false; kind: "aborted"; reason: string }>((r) => {
            resolveRefresh = r;
          })
      )
      .mockRejectedValueOnce(new Error("Socket hangup"));

    const { result, rerender } = renderHook(
      ({ loc }: { loc: GpsUserLocation | null }) =>
        useOutdoorAirQuality(loc, { fetchAqiFn }),
      { initialProps: { loc: null } as { loc: GpsUserLocation | null } }
    );

    // Calling refresh with null location is a safe no-op
    await act(async () => {
      await result.current.refresh();
    });
    expect(fetchAqiFn).not.toHaveBeenCalled();

    // Hidden start -> initial fetch still runs, timer does NOT run until visible
    rerender({ loc: GPS_DELHI });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.aqiState).toBe("fresh");

    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS * 2);
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);

    // Become visible -> restarts timer
    act(() => {
      setVisibility("visible");
    });

    // Manual refresh keeps existing data while in refreshing state, then handles aborted cleanly
    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });
    expect(result.current.aqiState).toBe("refreshing");
    expect(result.current.isRefreshing).toBe(true);
    expect(result.current.data).toEqual(FRESH_AQI);

    await act(async () => {
      resolveRefresh({ ok: false, kind: "aborted", reason: "Cancelled" });
      await refreshPromise;
    });
    expect(result.current.data).toEqual(FRESH_AQI);

    // Thrown fetchAqiFn during scheduled auto-refresh -> safe network_error
    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(result.current.aqiState).toBe("network_error");
  });

  it("does not trigger a duplicate AQI request when GPS metadata (city/state) enriches unchanged coordinates, but fetches on new coordinates or manual switch", async () => {
    const fetchAqiFn = jest.fn().mockResolvedValue({ ok: true, data: FRESH_AQI });
    const unenrichedGps: GpsUserLocation = {
      source: "GPS",
      granularity: "PRECISE",
      latitude: 28.6139,
      longitude: 77.209,
      accuracyMeters: 20,
    };

    const { result, rerender } = renderHook(
      ({ loc }: { loc: GpsUserLocation | ManualUserLocation }) =>
        useOutdoorAirQuality(loc, { fetchAqiFn, autoRefreshEnabled: false }),
      { initialProps: { loc: unenrichedGps as GpsUserLocation | ManualUserLocation } }
    );

    await waitFor(() => expect(result.current.aqiState).toBe("fresh"));
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);

    // Reverse-geocode metadata enrichment updates city/state for identical GPS coordinates -> NO duplicate request
    rerender({
      loc: {
        ...unenrichedGps,
        city: "New Delhi",
        state: "Delhi",
      },
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchAqiFn).toHaveBeenCalledTimes(1);
    expect(result.current.aqiState).toBe("fresh");

    // Different GPS coordinates -> triggers a new lookup
    rerender({
      loc: {
        ...unenrichedGps,
        latitude: 28.7041,
        longitude: 77.1025,
      },
    });
    await waitFor(() => expect(fetchAqiFn).toHaveBeenCalledTimes(2));

    // Manual location -> triggers a new lookup
    rerender({ loc: MANUAL_PUNE });
    await waitFor(() => expect(fetchAqiFn).toHaveBeenCalledTimes(3));
  });
});
