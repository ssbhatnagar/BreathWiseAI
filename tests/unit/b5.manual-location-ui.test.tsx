import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { ManualLocationControl } from "@/frontend/components/location/ManualLocationControl";
import { useGpsLocation } from "@/frontend/hooks/useGpsLocation";
import { useManualCityLocation } from "@/frontend/hooks/useManualCityLocation";
import { resolveManualCityCandidate } from "@/frontend/services/manual-geocode.client";
import type {
  CitySearchCandidate,
  ManualGeocodeResponseData,
  ManualUserLocation,
} from "@/shared/types/location";

const DELHI_CANDIDATE: CitySearchCandidate = {
  eLoc: "38FD1E",
  cityName: "New Delhi",
  state: "Delhi",
  district: "New Delhi",
  displayAddress: "New Delhi, Delhi",
  source: "manual",
};

const VALID_MANUAL_LOCATION: ManualUserLocation = {
  source: "MANUAL",
  granularity: "CITY",
  latitude: 28.62137,
  longitude: 77.2148,
  accuracyMeters: null,
  city: "New Delhi",
  state: "Delhi",
  country: "India",
};

const VALID_RESPONSE_DATA: ManualGeocodeResponseData = {
  source: "manual",
  granularity: "city_reference_point",
  accuracy: null,
  eLoc: "38FD1E",
  city: "New Delhi",
  state: "Delhi",
  district: "New Delhi",
  country: "India",
  coordinates: { latitude: 28.62137, longitude: 77.2148 },
  location: VALID_MANUAL_LOCATION,
  attribution: "GeoNames",
};

function makeMockResponse(
  payload: unknown,
  status = 200,
  rejectJson = false
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: rejectJson
      ? jest.fn().mockRejectedValue(new Error("Invalid JSON"))
      : jest.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

describe("P1-B B5: Manual City Resolution Client, Hook & Attribution UI", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("resolveManualCityCandidate validates returned ManualUserLocation and rejects malformed/error payloads", async () => {
    const okFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse({ ok: true, data: VALID_RESPONSE_DATA })) as unknown as typeof fetch;

    const okResult = await resolveManualCityCandidate(DELHI_CANDIDATE, {
      fetchImpl: okFetch,
    });
    expect(okResult).toEqual({
      ok: true,
      location: VALID_MANUAL_LOCATION,
      data: VALID_RESPONSE_DATA,
    });

    const errFetch = jest
      .fn()
      .mockResolvedValue(
        makeMockResponse({ ok: false, error: { code: "GEONAMES_AMBIGUOUS", message: "City match ambiguous." } }, 422)
      ) as unknown as typeof fetch;
    const errResult = await resolveManualCityCandidate(DELHI_CANDIDATE, {
      fetchImpl: errFetch,
    });
    expect(errResult).toEqual({ ok: false, reason: "City match ambiguous." });

    const invalidCoordsFetch = jest
      .fn()
      .mockResolvedValue(
        makeMockResponse({
          ok: true,
          data: {
            ...VALID_RESPONSE_DATA,
            location: { ...VALID_MANUAL_LOCATION, latitude: "28.62" },
          },
        })
      ) as unknown as typeof fetch;
    const invalidResult = await resolveManualCityCandidate(DELHI_CANDIDATE, {
      fetchImpl: invalidCoordsFetch,
    });
    expect(invalidResult.ok).toBe(false);
  });

  it("prevents duplicate submissions, ignores stale/unmounted callbacks, and preserves existing GPS when manual resolution fails", async () => {
    const gpsGeo = {
      getCurrentPosition: jest.fn((success: PositionCallback) => {
        success({
          coords: {
            latitude: 28.6139,
            longitude: 77.209,
            accuracy: 15,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          } as GeolocationCoordinates,
          timestamp: 1_700_000_000_000,
        } as GeolocationPosition);
      }),
    };

    const { result: gpsHook } = renderHook(() =>
      useGpsLocation({ acquisitionOptions: { geolocation: gpsGeo } })
    );
    await act(async () => {
      await gpsHook.current.requestGpsLocation();
    });
    const originalGps = gpsHook.current.selectedLocation;

    let resolvePending!: (val: { ok: false; reason: string }) => void;
    const failingResolver = jest.fn(
      () =>
        new Promise<{ ok: false; reason: string }>((resolve) => {
          resolvePending = resolve;
        })
    );

    const onLocationResolved = jest.fn((loc: ManualUserLocation) => {
      gpsHook.current.selectManualLocation(loc);
    });

    const { result: manualHook } = renderHook(() =>
      useManualCityLocation({
        resolveFn: failingResolver,
        onLocationResolved,
      })
    );

    let firstPromise!: Promise<ManualUserLocation | null>;
    let dupPromise!: Promise<ManualUserLocation | null>;
    act(() => {
      firstPromise = manualHook.current.resolveCity(DELHI_CANDIDATE);
      dupPromise = manualHook.current.resolveCity(DELHI_CANDIDATE);
    });
    expect(failingResolver).toHaveBeenCalledTimes(1);
    expect(manualHook.current.status).toBe("loading");

    await act(async () => {
      resolvePending({ ok: false, reason: "Unable to resolve coordinates." });
      expect(await firstPromise).toBeNull();
      expect(await dupPromise).toBeNull();
    });

    expect(manualHook.current.status).toBe("error");
    expect(onLocationResolved).not.toHaveBeenCalled();
    expect(gpsHook.current.selectedLocation).toEqual(originalGps);
  });

  it("renders GeoNames attribution, city reference point label, error state, and switch-to-GPS action", async () => {
    const resolveFn = jest
      .fn()
      .mockResolvedValue({ ok: true, location: VALID_MANUAL_LOCATION, data: VALID_RESPONSE_DATA });
    const onResolvedLocation = jest.fn();
    const onSwitchToGps = jest.fn();

    render(
      <ManualLocationControl
        onResolvedLocation={onResolvedLocation}
        onSwitchToGps={onSwitchToGps}
        resolveOptions={{ resolveFn }}
        selectedCandidate={DELHI_CANDIDATE}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/New Delhi/i);
    });
    expect(onResolvedLocation).toHaveBeenCalledWith(VALID_MANUAL_LOCATION);
    expect(
      screen.getByText(/City reference point \(not device GPS\)/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /GeoNames/i })).toHaveAttribute(
      "href",
      "https://www.geonames.org"
    );

    fireEvent.click(screen.getByRole("button", { name: /Use GPS Instead/i }));
    expect(onSwitchToGps).toHaveBeenCalledTimes(1);
  });

  it("handles client timeout/abort/network/malformed JSON, stale unmount safety, error retry, and null candidate UI cleanly", async () => {
    jest.useFakeTimers();

    // Client timeout, pre-aborted signal, mid-flight abort, network error, bad JSON, unexpected shape
    const unusedFetch = jest.fn() as unknown as typeof fetch;
    const preAborted = new AbortController();
    preAborted.abort();
    expect(
      await resolveManualCityCandidate(DELHI_CANDIDATE, {
        fetchImpl: unusedFetch,
        signal: preAborted.signal,
      })
    ).toEqual({ ok: false, reason: "Request aborted.", aborted: true });

    const midController = new AbortController();
    const midAbortFetch = jest.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_res, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    ) as unknown as typeof fetch;
    const midPromise = resolveManualCityCandidate(
      { eLoc: "38FD1E", cityName: "New Delhi", source: "manual" },
      { fetchImpl: midAbortFetch, signal: midController.signal }
    );
    midController.abort();
    expect(await midPromise).toEqual({
      ok: false,
      reason: "Request aborted.",
      aborted: true,
    });

    const genericErrFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse({}, 500)) as unknown as typeof fetch;
    expect(
      (
        await resolveManualCityCandidate(DELHI_CANDIDATE, {
          fetchImpl: genericErrFetch,
        })
      ).ok
    ).toBe(false);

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
    const timeoutPromise = resolveManualCityCandidate(DELHI_CANDIDATE, {
      fetchImpl: abortFetch,
      timeoutMs: 100,
    });
    jest.advanceTimersByTime(100);
    expect(await timeoutPromise).toEqual({
      ok: false,
      reason: "City coordinate lookup timed out.",
    });

    const netFetch = jest
      .fn()
      .mockRejectedValue(new Error("Offline")) as unknown as typeof fetch;
    expect(
      await resolveManualCityCandidate(DELHI_CANDIDATE, { fetchImpl: netFetch })
    ).toEqual({ ok: false, reason: "Unable to resolve city coordinates." });

    const badJsonFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse(null, 200, true)) as unknown as typeof fetch;
    expect(
      (
        await resolveManualCityCandidate(DELHI_CANDIDATE, {
          fetchImpl: badJsonFetch,
        })
      ).ok
    ).toBe(false);

    const badShapeFetch = jest
      .fn()
      .mockResolvedValue(makeMockResponse({ ok: false })) as unknown as typeof fetch;
    expect(
      (
        await resolveManualCityCandidate(DELHI_CANDIDATE, {
          fetchImpl: badShapeFetch,
        })
      ).ok
    ).toBe(false);

    const gpsInsteadOfManualFetch = jest
      .fn()
      .mockResolvedValue(
        makeMockResponse({
          ok: true,
          data: {
            ...VALID_RESPONSE_DATA,
            location: {
              source: "GPS",
              granularity: "PRECISE",
              latitude: 28.6,
              longitude: 77.2,
              accuracyMeters: 20,
            },
          },
        })
      ) as unknown as typeof fetch;
    expect(
      (
        await resolveManualCityCandidate(DELHI_CANDIDATE, {
          fetchImpl: gpsInsteadOfManualFetch,
        })
      ).ok
    ).toBe(false);

    // Hook unmount & reset & error UI retry flow
    let resolveUnmounted!: (val: {
      ok: true;
      location: ManualUserLocation;
      data: ManualGeocodeResponseData;
    }) => void;
    const pendingResolveFn = jest.fn(
      () =>
        new Promise<{
          ok: true;
          location: ManualUserLocation;
          data: ManualGeocodeResponseData;
        }>((resolve) => {
          resolveUnmounted = resolve;
        })
    );
    const { result, unmount } = renderHook(() =>
      useManualCityLocation({ resolveFn: pendingResolveFn })
    );
    let unmountPromise!: Promise<ManualUserLocation | null>;
    act(() => {
      unmountPromise = result.current.resolveCity(DELHI_CANDIDATE);
    });
    unmount();
    await act(async () => {
      resolveUnmounted({
        ok: true,
        location: VALID_MANUAL_LOCATION,
        data: VALID_RESPONSE_DATA,
      });
      expect(await unmountPromise).toBeNull();
    });

    // Supersede candidate & aborted return handling
    const signals: AbortSignal[] = [];
    const supersedeHook = renderHook(() =>
      useManualCityLocation({
        resolveFn: jest.fn((_c, opts) => {
          if (opts?.signal) signals.push(opts.signal);
          if (signals.length === 1) {
            return new Promise(() => undefined);
          }
          return Promise.resolve({ ok: false, reason: "Aborted", aborted: true });
        }),
      })
    );
    act(() => {
      void supersedeHook.result.current.resolveCity(DELHI_CANDIDATE);
    });
    await act(async () => {
      await supersedeHook.result.current.resolveCity({
        eLoc: "PUN001",
        cityName: "Pune",
        source: "manual",
      });
    });
    expect(signals[0].aborted).toBe(true);
    expect(supersedeHook.result.current.status).toBe("loading");

    const resetHook = renderHook(() =>
      useManualCityLocation({
        resolveFn: jest.fn().mockRejectedValue(new Error("boom")),
      })
    );
    await act(async () => {
      await resetHook.result.current.resolveCity(DELHI_CANDIDATE);
    });
    expect(resetHook.result.current.status).toBe("error");
    act(() => {
      resetHook.result.current.reset();
    });
    expect(resetHook.result.current.status).toBe("idle");

    // UI error -> explicit Retry City Lookup -> success recovery + null candidate render
    jest.useRealTimers();
    const retryResolveFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "GeoNames temporarily busy." })
      .mockResolvedValueOnce({
        ok: true,
        location: VALID_MANUAL_LOCATION,
        data: VALID_RESPONSE_DATA,
      });

    const { rerender } = render(
      <ManualLocationControl
        resolveOptions={{ resolveFn: retryResolveFn }}
        selectedCandidate={null}
      />
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <ManualLocationControl
        resolveOptions={{ resolveFn: retryResolveFn }}
        selectedCandidate={DELHI_CANDIDATE}
      />
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/temporarily busy/i);

    fireEvent.click(
      screen.getByRole("button", { name: /Retry City Lookup/i })
    );
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/New Delhi/i);
    });

    // Re-render identical candidate (no duplicate lookup) & candidate without state
    rerender(
      <ManualLocationControl
        resolveOptions={{ resolveFn: retryResolveFn }}
        selectedCandidate={DELHI_CANDIDATE}
      />
    );
    expect(retryResolveFn).toHaveBeenCalledTimes(2);

    const noStateLoc: ManualUserLocation = {
      source: "MANUAL",
      granularity: "CITY",
      latitude: 26.9124,
      longitude: 75.7873,
      accuracyMeters: null,
      city: "Jaipur",
    };
    const noStateResolveFn = jest.fn().mockResolvedValue({
      ok: true,
      location: noStateLoc,
      data: { ...VALID_RESPONSE_DATA, city: "Jaipur", location: noStateLoc },
    });
    rerender(
      <ManualLocationControl
        resolveOptions={{ resolveFn: noStateResolveFn }}
        selectedCandidate={{ eLoc: "JAI001", cityName: "Jaipur", source: "manual" }}
      />
    );
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Jaipur/i);
    });
  });
});
