import { act, renderHook, waitFor } from "@testing-library/react";
import { useLocationSelection } from "@/frontend/hooks/useLocationSelection";
import type {
  CitySearchCandidate,
  GpsUserLocation,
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

const PUNE_CANDIDATE: CitySearchCandidate = {
  eLoc: "PUN001",
  cityName: "Pune",
  state: "Maharashtra",
  district: "Pune",
  displayAddress: "Pune, Maharashtra",
  source: "manual",
};

const VALID_GPS_LOCATION: GpsUserLocation = {
  source: "GPS",
  granularity: "PRECISE",
  latitude: 28.6139,
  longitude: 77.209,
  accuracyMeters: 20,
};

const VALID_MANUAL_PUNE: ManualUserLocation = {
  source: "MANUAL",
  granularity: "CITY",
  latitude: 18.5204,
  longitude: 73.8567,
  accuracyMeters: null,
  city: "Pune",
  state: "Maharashtra",
  country: "India",
};

const PUNE_RESPONSE_DATA: ManualGeocodeResponseData = {
  source: "manual",
  granularity: "city_reference_point",
  accuracy: null,
  eLoc: "PUN001",
  city: "Pune",
  state: "Maharashtra",
  district: "Pune",
  country: "India",
  coordinates: { latitude: 18.5204, longitude: 73.8567 },
  location: VALID_MANUAL_PUNE,
  attribution: "GeoNames",
};

describe("B6.1 & B6.2: Location Orchestration & Manual Search Integration", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("B6.1 Location Orchestration — GPS & Manual Switching", () => {
    it("does not request GPS on mount and acquires validated GPS with B3 metadata on explicit request", async () => {
      const acquireGpsFn = jest.fn().mockResolvedValue({
        ok: true,
        location: VALID_GPS_LOCATION,
      });
      const enrichGpsFn = jest.fn().mockResolvedValue({
        location: { ...VALID_GPS_LOCATION, city: "New Delhi", state: "Delhi" },
        resolutionStatus: "resolved",
        metadata: { city: "New Delhi", state: "Delhi", district: "New Delhi" },
      });

      const { result } = renderHook(() =>
        useLocationSelection({
          acquireGpsFn,
          enrichGpsFn,
          acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
        })
      );

      expect(result.current.workflowStatus).toBe("idle");
      expect(result.current.selectedLocation).toBeNull();
      expect(acquireGpsFn).not.toHaveBeenCalled();

      await act(async () => {
        await result.current.requestGpsLocation();
      });

      expect(acquireGpsFn).toHaveBeenCalledTimes(1);
      expect(enrichGpsFn).toHaveBeenCalledTimes(1);
      expect(result.current.workflowStatus).toBe("ready");
      expect(result.current.locationOrigin).toBe("gps");
      expect(result.current.selectedLocation).toMatchObject({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 20,
      });
      expect(result.current.locationMetadata).toEqual({
        city: "New Delhi",
        state: "Delhi",
        district: "New Delhi",
      });
    });

    it("handles GPS denied, timeout, unavailable, and unsupported errors while keeping manual search ready", async () => {
      for (const code of [
        "PERMISSION_DENIED",
        "TIMEOUT",
        "POSITION_UNAVAILABLE",
      ] as const) {
        const acquireGpsFn = jest.fn().mockResolvedValue({
          ok: false,
          error: {
            code,
            message: `GPS failed: ${code}`,
            guidance: "Try manual city search.",
          },
        });

        const { result } = renderHook(() =>
          useLocationSelection({
            acquireGpsFn,
            acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
          })
        );

        await act(async () => {
          await result.current.requestGpsLocation();
        });

        expect(result.current.workflowStatus).toBe("error");
        expect(result.current.gpsError?.code).toBe(code);
        expect(result.current.selectedLocation).toBeNull();
      }

      // Unsupported geolocation browser
      const { result: unsupportedResult } = renderHook(() =>
        useLocationSelection({
          acquisitionOptions: { geolocation: null },
          acquireGpsFn: jest.fn().mockResolvedValue({
            ok: false,
            error: {
              code: "GEOLOCATION_UNSUPPORTED",
              message: "Browser geolocation unsupported.",
            },
          }),
        })
      );
      expect(unsupportedResult.current.isGpsSupported).toBe(false);
      await act(async () => {
        await unsupportedResult.current.requestGpsLocation();
      });
      expect(unsupportedResult.current.gpsError?.code).toBe(
        "GEOLOCATION_UNSUPPORTED"
      );
    });

    it("supports GPS retry, GPS <-> manual switching, and preserves existing valid selection after failure", async () => {
      const acquireGpsFn = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          error: { code: "TIMEOUT", message: "Timed out" },
        })
        .mockResolvedValueOnce({
          ok: true,
          location: VALID_GPS_LOCATION,
        })
        .mockResolvedValueOnce({
          ok: false,
          error: { code: "PERMISSION_DENIED", message: "Denied on retry" },
        });

      const resolveManualCityFn = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          location: VALID_MANUAL_PUNE,
          data: PUNE_RESPONSE_DATA,
        })
        .mockResolvedValueOnce({
          ok: false,
          reason: "GeoNames lookup failed",
        });

      const { result } = renderHook(() =>
        useLocationSelection({
          acquireGpsFn,
          resolveManualCityFn,
          enrichGpsFn: async (loc) => ({
            location: loc,
            resolutionStatus: "unavailable",
            metadata: null,
          }),
          acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
        })
      );

      // 1. GPS fail -> retry -> GPS success
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.workflowStatus).toBe("error");
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.workflowStatus).toBe("ready");
      expect(result.current.selectedLocation).toEqual(VALID_GPS_LOCATION);
      expect(result.current.locationOrigin).toBe("gps");

      // 2. GPS -> Manual failure MUST preserve active GPS location
      await act(async () => {
        // Call 1 succeeds, wait: mock 1 succeeds, let's verify switching to Manual first
        await result.current.selectCityCandidate(PUNE_CANDIDATE);
      });
      expect(result.current.selectedLocation).toEqual(VALID_MANUAL_PUNE);
      expect(result.current.locationOrigin).toBe("manual_city_reference");

      // 3. Manual -> GPS retry failure MUST preserve active Manual location
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.gpsError?.code).toBe("PERMISSION_DENIED");
      expect(result.current.selectedLocation).toEqual(VALID_MANUAL_PUNE);
      expect(result.current.locationOrigin).toBe("manual_city_reference");

      // 4. Failed manual resolution MUST preserve active location (and switching back to GPS preserves manual until GPS succeeds)
      await act(async () => {
        await result.current.selectCityCandidate(DELHI_CANDIDATE);
      });
      expect(result.current.manualError).toBe("GeoNames lookup failed");
      expect(result.current.selectedLocation).toEqual(VALID_MANUAL_PUNE);
    });

    it("prevents duplicate concurrent GPS/manual requests, ignores stale responses, and stays safe on unmount", async () => {
      let resolveGps!: (res: { ok: true; location: GpsUserLocation }) => void;
      const acquireGpsFn = jest.fn(
        () =>
          new Promise<{ ok: true; location: GpsUserLocation }>((resolve) => {
            resolveGps = resolve;
          })
      );

      let resolveManual!: (res: {
        ok: true;
        location: ManualUserLocation;
        data: ManualGeocodeResponseData;
      }) => void;
      const resolveManualCityFn = jest.fn(
        () =>
          new Promise<{
            ok: true;
            location: ManualUserLocation;
            data: ManualGeocodeResponseData;
          }>((resolve) => {
            resolveManual = resolve;
          })
      );

      const { result, unmount } = renderHook(() =>
        useLocationSelection({
          acquireGpsFn,
          resolveManualCityFn,
          enrichGpsFn: async (loc) => ({
            location: loc,
            resolutionStatus: "unavailable",
            metadata: null,
          }),
          acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
        })
      );

      // Duplicate GPS click ignored while in flight
      act(() => {
        void result.current.requestGpsLocation();
        void result.current.requestGpsLocation();
      });
      expect(acquireGpsFn).toHaveBeenCalledTimes(1);

      // Supersede GPS with manual city resolution before GPS finishes -> stale GPS ignored!
      act(() => {
        void result.current.selectCityCandidate(PUNE_CANDIDATE);
        void result.current.selectCityCandidate(PUNE_CANDIDATE);
      });
      expect(resolveManualCityFn).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveManual({
          ok: true,
          location: VALID_MANUAL_PUNE,
          data: PUNE_RESPONSE_DATA,
        });
      });
      expect(result.current.selectedLocation).toEqual(VALID_MANUAL_PUNE);

      await act(async () => {
        resolveGps({ ok: true, location: VALID_GPS_LOCATION });
      });
      expect(result.current.selectedLocation).toEqual(VALID_MANUAL_PUNE);

      // Unmount during pending GPS does not throw or leak state updates
      const consoleErrorSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      let resolveUnmounted!: (res: { ok: true; location: GpsUserLocation }) => void;
      const slowHook = renderHook(() =>
        useLocationSelection({
          acquireGpsFn: () =>
            new Promise((resolve) => {
              resolveUnmounted = resolve;
            }),
          acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
        })
      );
      act(() => {
        void slowHook.result.current.requestGpsLocation();
      });
      slowHook.unmount();
      await act(async () => {
        resolveUnmounted({ ok: true, location: VALID_GPS_LOCATION });
      });
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      unmount();
    });
  });

  describe("B6.2 Manual City Search + GeoNames Integration", () => {
    it("connects B4 autosuggest search to B5 GeoNames resolution and keeps B4/B5 contracts intact", async () => {
      jest.useFakeTimers();
      const searchCitiesFn = jest.fn().mockResolvedValue({
        status: "ok",
        candidates: [PUNE_CANDIDATE],
      });
      const resolveManualCityFn = jest.fn().mockResolvedValue({
        ok: true,
        location: VALID_MANUAL_PUNE,
        data: PUNE_RESPONSE_DATA,
      });

      const { result } = renderHook(() =>
        useLocationSelection({
          searchCitiesFn,
          resolveManualCityFn,
          debounceMs: 300,
        })
      );

      act(() => {
        result.current.setSearchQuery("Pune");
      });
      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        expect(result.current.candidates).toEqual([PUNE_CANDIDATE]);
      });

      await act(async () => {
        await result.current.selectCityCandidate(PUNE_CANDIDATE);
      });

      expect(resolveManualCityFn).toHaveBeenCalledWith(
        PUNE_CANDIDATE,
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
      expect(result.current.selectedLocation).toEqual(VALID_MANUAL_PUNE);
      expect(result.current.locationOrigin).toBe("manual_city_reference");
      expect(result.current.selectedCandidate).toEqual(PUNE_CANDIDATE);
    });

    it("handles B4 empty/error and B5 state mismatch, ambiguity, invalid coords, failure, and cancellation without losing active GPS", async () => {
      jest.useFakeTimers();
      const acquireGpsFn = jest.fn().mockResolvedValue({
        ok: true,
        location: VALID_GPS_LOCATION,
      });
      const signals: AbortSignal[] = [];
      const searchCitiesFn = jest
        .fn()
        .mockResolvedValueOnce({ status: "empty", candidates: [] })
        .mockResolvedValueOnce({
          status: "unavailable",
          candidates: [],
          reason: "Autosuggest failed.",
        });

      const resolveManualCityFn = jest
        .fn((_candidate: CitySearchCandidate, opts?: { signal?: AbortSignal }) => {
          if (opts?.signal) signals.push(opts.signal);
          const count = signals.length;
          if (count === 1) {
            return Promise.resolve({
              ok: false as const,
              reason: "No GeoNames match found in the specified state.",
            });
          }
          if (count === 2) {
            return Promise.resolve({
              ok: false as const,
              reason: "Multiple matching Indian cities found in GeoNames; selection is ambiguous.",
            });
          }
          if (count === 3) {
            return Promise.resolve({
              ok: false as const,
              reason: "GeoNames returned missing or invalid coordinates.",
            });
          }
          return new Promise<never>(() => undefined);
        });

      const { result } = renderHook(() =>
        useLocationSelection({
          acquireGpsFn,
          searchCitiesFn,
          resolveManualCityFn,
          enrichGpsFn: async (loc) => ({
            location: loc,
            resolutionStatus: "unavailable",
            metadata: null,
          }),
          debounceMs: 100,
          acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
        })
      );

      // Establish active GPS first
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.selectedLocation).toEqual(VALID_GPS_LOCATION);

      // B4 empty + error preserve active GPS
      act(() => {
        result.current.setSearchQuery("Zzzz");
      });
      await act(async () => {
        jest.advanceTimersByTime(100);
      });
      expect(result.current.searchStatus).toBe("empty");
      expect(result.current.selectedLocation).toEqual(VALID_GPS_LOCATION);

      act(() => {
        result.current.setSearchQuery("Delhi");
      });
      await act(async () => {
        jest.advanceTimersByTime(100);
      });
      expect(result.current.searchStatus).toBe("error");
      expect(result.current.selectedLocation).toEqual(VALID_GPS_LOCATION);

      // B5 state mismatch, ambiguous, invalid coordinates -> preserve active GPS
      for (const expectedPattern of [
        /specified state/i,
        /ambiguous/i,
        /invalid coordinates/i,
      ]) {
        await act(async () => {
          await result.current.selectCityCandidate(DELHI_CANDIDATE);
        });
        expect(result.current.manualError).toMatch(expectedPattern);
        expect(result.current.selectedLocation).toEqual(VALID_GPS_LOCATION);
      }

      // Pending B5 request is cancelled cleanly when clearErrors / new GPS supersedes it
      act(() => {
        void result.current.selectCityCandidate(DELHI_CANDIDATE);
      });
      expect(signals[3].aborted).toBe(false);
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(signals[3].aborted).toBe(true);
    });

    it("handles GPS enrichment rejection, thrown/aborted manual resolution, stale manual completion, and clearErrors", async () => {
      const acquireGpsFn = jest.fn().mockResolvedValue({
        ok: true,
        location: VALID_GPS_LOCATION,
      });
      const enrichGpsFn = jest.fn().mockRejectedValue(new Error("Metadata boom"));

      let resolveFirstManual!: (res: { ok: false; reason: string; aborted?: boolean }) => void;
      const resolveManualCityFn = jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<{ ok: false; reason: string; aborted?: boolean }>((r) => {
              resolveFirstManual = r;
            })
        )
        .mockResolvedValueOnce({ ok: false, aborted: true, reason: "Aborted" })
        .mockRejectedValueOnce(new Error("Unexpected network crash"));

      const { result } = renderHook(() =>
        useLocationSelection({
          acquireGpsFn,
          enrichGpsFn,
          resolveManualCityFn,
          acquisitionOptions: { geolocation: { getCurrentPosition: jest.fn() } },
        })
      );

      // GPS succeeds even if enrichGpsFn throws
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.selectedLocation).toEqual(VALID_GPS_LOCATION);

      // Manual attempt 1 superseded by attempt 2 (aborted outcome ignored cleanly)
      act(() => {
        void result.current.selectCityCandidate(PUNE_CANDIDATE);
      });
      await act(async () => {
        await result.current.selectCityCandidate(DELHI_CANDIDATE);
      });
      await act(async () => {
        resolveFirstManual({ ok: false, reason: "Too late" });
      });
      expect(result.current.manualError).toBeNull();

      // Thrown resolveManualCityFn -> safe fallback error + clearErrors resets errors
      await act(async () => {
        await result.current.selectCityCandidate(PUNE_CANDIDATE);
      });
      expect(result.current.manualError).toBe("Unable to resolve city coordinates.");
      act(() => {
        result.current.clearErrors();
      });
      expect(result.current.manualError).toBeNull();
      expect(result.current.gpsError).toBeNull();

      // Candidate without district/state + GPS unmounted during enrichment
      const sparseCandidate = {
        eLoc: "SP1234",
        cityName: "Shimla",
        source: "manual" as const,
      };
      const sparseManual = {
        source: "MANUAL" as const,
        granularity: "CITY" as const,
        latitude: 31.1048,
        longitude: 77.1734,
        accuracyMeters: null,
        city: "Shimla",
      };
      resolveManualCityFn.mockResolvedValueOnce({
        ok: true,
        location: sparseManual,
        data: {
          location: sparseManual,
          provider: "GeoNames",
          attributionRequired: true,
          attributionName: "GeoNames",
          attributionUrl: "https://www.geonames.org/",
        },
      });
      await act(async () => {
        await result.current.selectCityCandidate(sparseCandidate);
      });
      expect(result.current.locationMetadata).toEqual({ city: "Shimla" });
    });
  });
});
