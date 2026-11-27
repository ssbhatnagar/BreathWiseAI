import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { GpsLocationControl } from "@/frontend/components/location/GpsLocationControl";
import { useGpsLocation } from "@/frontend/hooks/useGpsLocation";
import {
  DEFAULT_GPS_TIMEOUT_MS,
  acquireGpsLocation,
  isGeolocationSupported,
  type GeolocationLike,
  type PermissionsLike,
} from "@/frontend/services/geolocation.client";
import type { ManualUserLocation, UserLocation } from "@/shared/types/location";

function makePosition(
  coords: Partial<GeolocationCoordinates>
): GeolocationPosition {
  return {
    coords: {
      latitude: 28.6139,
      longitude: 77.209,
      accuracy: 25,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      ...coords,
    } as GeolocationCoordinates,
    timestamp: 1_700_000_000_000,
  } as GeolocationPosition;
}

function makePositionError(code: number, message: string): GeolocationPositionError {
  return {
    code,
    message,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  } as GeolocationPositionError;
}

describe("P1-B B2: Browser GPS Acquisition", () => {
  const originalGeolocationDescriptor = Object.getOwnPropertyDescriptor(
    window.navigator,
    "geolocation"
  );
  const originalPermissionsDescriptor = Object.getOwnPropertyDescriptor(
    window.navigator,
    "permissions"
  );

  afterEach(() => {
    if (originalGeolocationDescriptor) {
      Object.defineProperty(
        window.navigator,
        "geolocation",
        originalGeolocationDescriptor
      );
    } else {
      Reflect.deleteProperty(window.navigator, "geolocation");
    }

    if (originalPermissionsDescriptor) {
      Object.defineProperty(
        window.navigator,
        "permissions",
        originalPermissionsDescriptor
      );
    } else {
      Reflect.deleteProperty(window.navigator, "permissions");
    }
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function installNavigatorGeolocation(
    geolocation: GeolocationLike | undefined,
    permissions?: PermissionsLike
  ) {
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: geolocation,
    });
    if (permissions !== undefined) {
      Object.defineProperty(window.navigator, "permissions", {
        configurable: true,
        value: permissions,
      });
    }
  }

  describe("Group A — Browser support and permission", () => {
    it("1. detects supported Geolocation API and renders GPS option without requesting location on mount", () => {
      const getCurrentPosition = jest.fn();
      installNavigatorGeolocation({ getCurrentPosition });

      expect(isGeolocationSupported()).toBe(true);

      render(<GpsLocationControl />);
      expect(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      ).toBeEnabled();
      expect(
        screen.getByRole("button", { name: /Choose City Manually/i })
      ).toBeEnabled();
      expect(getCurrentPosition).not.toHaveBeenCalled();
    });

    it("2. handles unsupported Geolocation API cleanly while keeping manual city option available", () => {
      installNavigatorGeolocation(undefined);

      expect(isGeolocationSupported()).toBe(false);

      const onManualSelectRequest = jest.fn();
      render(<GpsLocationControl onManualSelectRequest={onManualSelectRequest} />);

      expect(screen.getByRole("alert")).toHaveTextContent(
        /does not support browser geolocation/i
      );
      const manualBtn = screen.getByRole("button", {
        name: /Choose City Manually/i,
      });
      expect(manualBtn).toBeEnabled();
      fireEvent.click(manualBtn);
      expect(onManualSelectRequest).toHaveBeenCalledTimes(1);
    });

    it("3. requests location on explicit click when permission is granted and receives valid coordinates", async () => {
      const getCurrentPosition = jest.fn<
        void,
        Parameters<GeolocationLike["getCurrentPosition"]>
      >((success) => {
        success(makePosition({ latitude: 28.6139, longitude: 77.209, accuracy: 18 }));
      });
      installNavigatorGeolocation({ getCurrentPosition });
      const onLocationChange = jest.fn();

      render(<GpsLocationControl onLocationChange={onLocationChange} />);
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );

      await waitFor(() => {
        expect(onLocationChange).toHaveBeenCalledWith({
          source: "GPS",
          granularity: "PRECISE",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: 18,
        });
      });
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
      expect(getCurrentPosition.mock.calls[0][2]).toEqual({
        enableHighAccuracy: true,
        timeout: DEFAULT_GPS_TIMEOUT_MS,
        maximumAge: 0,
      });
    });

    it("4. on PERMISSION_DENIED keeps manual option available immediately and keeps GPS retry available with settings guidance", async () => {
      const getCurrentPosition = jest.fn(
        (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.(makePositionError(1, "User denied Geolocation"));
        }
      );
      const permissions: PermissionsLike = {
        query: jest.fn().mockResolvedValue({ state: "denied" }),
      };
      installNavigatorGeolocation({ getCurrentPosition }, permissions);

      render(<GpsLocationControl />);
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/browser or site settings/i);
      expect(
        screen.getByRole("button", { name: /Retry GPS Location/i })
      ).toBeEnabled();
      expect(
        screen.getByRole("button", { name: /Choose City Manually/i })
      ).toBeEnabled();
    });

    it("5. does not falsely classify a dismissed permission prompt as explicit permission denial", async () => {
      const getCurrentPosition = jest.fn(
        (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.(makePositionError(1, "Prompt closed without decision"));
        }
      );
      const permissions: PermissionsLike = {
        query: jest.fn().mockResolvedValue({ state: "prompt" }),
      };
      installNavigatorGeolocation({ getCurrentPosition }, permissions);

      const result = await acquireGpsLocation();
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("PERMISSION_DISMISSED");
        expect(result.error.code).not.toBe("PERMISSION_DENIED");
        expect(result.error.message).toMatch(/dismissed/i);
      }
    });

    it("returns neutral PERMISSION_NOT_GRANTED fallback with retry and manual options when Permissions API is unavailable or query rejects", async () => {
      const getCurrentPosition = jest.fn(
        (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.(makePositionError(1, "Permission prompt closed or denied"));
        }
      );

      // Case A: Permissions API unsupported / unavailable
      installNavigatorGeolocation({ getCurrentPosition }, undefined);
      Reflect.deleteProperty(window.navigator, "permissions");

      const unsupportedPermResult = await acquireGpsLocation();
      expect(unsupportedPermResult.ok).toBe(false);
      expect("location" in unsupportedPermResult).toBe(false);
      if (!unsupportedPermResult.ok) {
        expect(unsupportedPermResult.error.code).toBe("PERMISSION_NOT_GRANTED");
        expect(unsupportedPermResult.error.code).not.toBe("PERMISSION_DENIED");
        expect(unsupportedPermResult.error.message).toBe(
          "Location access was not granted."
        );
        expect(unsupportedPermResult.error.guidance).toBe(
          "The prompt may have been dismissed or blocked in browser/site settings. You can retry GPS or choose your city manually."
        );
      }

      // Case B: permissions.query() rejects cleanly in UI flow
      const rejectingPermissions: PermissionsLike = {
        query: jest.fn().mockRejectedValue(new Error("Permissions query unsupported")),
      };
      render(
        <GpsLocationControl
          acquisitionOptions={{
            geolocation: { getCurrentPosition },
            permissions: rejectingPermissions,
          }}
        />
      );
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        /Location access was not granted\. The prompt may have been dismissed or blocked in browser\/site settings\. You can retry GPS or choose your city manually\./i
      );
      expect(
        screen.getByRole("button", { name: /Retry GPS Location/i })
      ).toBeEnabled();
      expect(
        screen.getByRole("button", { name: /Choose City Manually/i })
      ).toBeEnabled();
    });
  });

  describe("Group B — GPS acquisition and accuracy", () => {
    it("6. returns validated GPS location for valid coordinates and acceptable accuracy", async () => {
      const geolocation: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          success(makePosition({ latitude: 19.076, longitude: 72.8777, accuracy: 45 }));
        }),
      };

      const result = await acquireGpsLocation({ geolocation, timeoutMs: 5000 });
      expect(result).toEqual({
        ok: true,
        location: {
          source: "GPS",
          granularity: "PRECISE",
          latitude: 19.076,
          longitude: 72.8777,
          accuracyMeters: 45,
        },
      });
      expect(geolocation.getCurrentPosition).toHaveBeenCalledWith(
        expect.any(Function),
        expect.any(Function),
        {
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 0,
        }
      );
    });

    it("7. accepts GPS accuracy of exactly 5,000 metres", async () => {
      const geolocation: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          success(makePosition({ accuracy: 5000 }));
        }),
      };

      const result = await acquireGpsLocation({ geolocation });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.location.accuracyMeters).toBe(5000);
      }
    });

    it("8. rejects GPS accuracy of 5,001 metres", async () => {
      const geolocation: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          success(makePosition({ accuracy: 5001 }));
        }),
      };

      const result = await acquireGpsLocation({ geolocation });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("INVALID_LOCATION_DATA");
      }
    });

    it("9. rejects missing GPS accuracy or malformed position payload with INVALID_LOCATION_DATA", async () => {
      const missingAccuracy: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          success(makePosition({ accuracy: undefined as unknown as number }));
        }),
      };
      const resMissing = await acquireGpsLocation({ geolocation: missingAccuracy });
      expect(resMissing.ok).toBe(false);
      expect("location" in resMissing).toBe(false);
      if (!resMissing.ok) {
        expect(resMissing.error.code).toBe("INVALID_LOCATION_DATA");
      }

      const missingCoords: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          success({} as GeolocationPosition);
        }),
      };
      const resCoords = await acquireGpsLocation({ geolocation: missingCoords });
      expect(resCoords.ok).toBe(false);
      expect("location" in resCoords).toBe(false);
      if (!resCoords.ok) {
        expect(resCoords.error.code).toBe("INVALID_LOCATION_DATA");
      }

      const nullPosition: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          success(null as unknown as GeolocationPosition);
        }),
      };
      const resNull = await acquireGpsLocation({ geolocation: nullPosition });
      expect(resNull.ok).toBe(false);
      expect("location" in resNull).toBe(false);
      if (!resNull.ok) {
        expect(resNull.error.code).toBe("INVALID_LOCATION_DATA");
      }
    });

    it("10. rejects zero, negative, NaN, and Infinity GPS accuracy", async () => {
      for (const badAccuracy of [0, -10, Number.NaN, Infinity, -Infinity]) {
        const geolocation: GeolocationLike = {
          getCurrentPosition: jest.fn((success) => {
            success(makePosition({ accuracy: badAccuracy }));
          }),
        };
        const result = await acquireGpsLocation({ geolocation });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe("INVALID_LOCATION_DATA");
        }
      }
    });

    it("11. rejects invalid or out-of-range coordinates from browser", async () => {
      for (const coords of [
        { latitude: 95, longitude: 77 },
        { latitude: 28, longitude: -185 },
        { latitude: Number.NaN, longitude: 77 },
        { latitude: 28, longitude: Infinity },
      ]) {
        const geolocation: GeolocationLike = {
          getCurrentPosition: jest.fn((success) => {
            success(makePosition(coords));
          }),
        };
        const result = await acquireGpsLocation({ geolocation });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe("INVALID_LOCATION_DATA");
        }
      }
    });

    it("12. handles GPS timeout error and keeps manual fallback available", async () => {
      const getCurrentPosition = jest.fn(
        (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.(makePositionError(3, "Position acquisition timed out"));
        }
      );
      installNavigatorGeolocation({ getCurrentPosition });

      render(<GpsLocationControl />);
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/timed out/i);
      expect(
        screen.getByRole("button", { name: /Choose City Manually/i })
      ).toBeEnabled();
    });

    it("13. handles POSITION_UNAVAILABLE and unexpected runtime throws cleanly with manual fallback", async () => {
      const unavailableGeo: GeolocationLike = {
        getCurrentPosition: jest.fn((_s, error) => {
          error?.(makePositionError(2, "Location information is unavailable"));
        }),
      };
      const unavailableResult = await acquireGpsLocation({
        geolocation: unavailableGeo,
      });
      expect(unavailableResult.ok).toBe(false);
      if (!unavailableResult.ok) {
        expect(unavailableResult.error.code).toBe("POSITION_UNAVAILABLE");
      }

      const throwingGeo: GeolocationLike = {
        getCurrentPosition: jest.fn(() => {
          throw new Error("Browser geolocation crashed");
        }),
      };
      const crashResult = await acquireGpsLocation({ geolocation: throwingGeo });
      expect(crashResult.ok).toBe(false);
      if (!crashResult.ok) {
        expect(crashResult.error.code).toBe("UNKNOWN_GEOLOCATION_ERROR");
      }
    });
  });

  describe("Group C — Retry and recovery", () => {
    it("14. allows explicit user retry trigger after an earlier GPS failure", async () => {
      let pendingRetrySuccess: PositionCallback | undefined;
      let attempt = 0;
      const getCurrentPosition = jest.fn(
        (success: PositionCallback, error?: PositionErrorCallback) => {
          attempt += 1;
          if (attempt === 1) {
            error?.(makePositionError(3, "Timed out"));
            return;
          }
          pendingRetrySuccess = success;
        }
      );
      installNavigatorGeolocation({ getCurrentPosition });
      const onLocationChange = jest.fn();

      render(<GpsLocationControl onLocationChange={onLocationChange} />);
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(/timed out/i);

      const retryButton = screen.getByRole("button", {
        name: /Retry GPS Location/i,
      });
      expect(retryButton).toBeEnabled();
      fireEvent.click(retryButton);

      expect(getCurrentPosition).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("status")).toHaveTextContent(/requesting/i);
      expect(onLocationChange).not.toHaveBeenCalled();

      act(() => {
        pendingRetrySuccess?.(makePosition({ accuracy: 25 }));
      });
      await waitFor(() => {
        expect(onLocationChange).toHaveBeenCalledTimes(1);
      });
    });

    it("15. transitions to successful GPS acquisition after user retry", async () => {
      let attempt = 0;
      const getCurrentPosition = jest.fn(
        (success: PositionCallback, error?: PositionErrorCallback) => {
          attempt += 1;
          if (attempt === 1) {
            error?.(makePositionError(3, "Timed out"));
            return;
          }
          success(makePosition({ latitude: 28.5355, longitude: 77.391, accuracy: 30 }));
        }
      );
      installNavigatorGeolocation({ getCurrentPosition });
      const onLocationChange = jest.fn();

      render(<GpsLocationControl onLocationChange={onLocationChange} />);
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(/timed out/i);

      fireEvent.click(
        screen.getByRole("button", { name: /Retry GPS Location/i })
      );

      await waitFor(() => {
        const status = screen.getByRole("status");
        expect(status).toHaveTextContent(/28\.5355.*77\.391/);
        expect(status).toHaveTextContent(/30\s*m/i);
      });
      expect(onLocationChange).toHaveBeenCalledWith({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.5355,
        longitude: 77.391,
        accuracyMeters: 30,
      });
      expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    });

    it("16. failed retry does not permanently disable the GPS option", async () => {
      const getCurrentPosition = jest.fn(
        (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.(makePositionError(2, "Unavailable"));
        }
      );
      installNavigatorGeolocation({ getCurrentPosition });

      render(<GpsLocationControl />);
      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );
      await screen.findByRole("alert");

      const retryBtn = screen.getByRole("button", {
        name: /Retry GPS Location/i,
      });
      expect(retryBtn).toBeEnabled();
      fireEvent.click(retryBtn);
      await screen.findByRole("alert");

      expect(
        screen.getByRole("button", { name: /Retry GPS Location/i })
      ).toBeEnabled();
      expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    });

    it("17. does not create an automatic retry loop after failure", async () => {
      jest.useFakeTimers();
      const getCurrentPosition = jest.fn(
        (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.(makePositionError(3, "Timeout"));
        }
      );

      const { result } = renderHook(() =>
        useGpsLocation({
          acquisitionOptions: { geolocation: { getCurrentPosition } },
        })
      );

      await act(async () => {
        await result.current.requestGpsLocation();
      });

      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    });

    it("18. prevents duplicate simultaneous GPS requests on repeated clicks", async () => {
      let resolveSuccess!: PositionCallback;
      const getCurrentPosition = jest.fn((success: PositionCallback) => {
        resolveSuccess = success;
      });
      installNavigatorGeolocation({ getCurrentPosition });

      render(<GpsLocationControl />);
      const gpsButton = screen.getByRole("button", {
        name: /Use Current GPS Location/i,
      });

      fireEvent.click(gpsButton);
      fireEvent.click(gpsButton);
      fireEvent.click(gpsButton);

      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("status")).toHaveTextContent(/requesting/i);

      act(() => {
        resolveSuccess(makePosition({ accuracy: 22 }));
      });

      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent(/28\.6139/);
      });
    });
  });

  describe("Group D — Lifecycle and selection safety", () => {
    it("19. prevents stale callback updates on unmount or obsolete superseded request", async () => {
      let pendingCallback!: PositionCallback;
      const geolocation: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          pendingCallback = success;
        }),
      };
      const consoleErrorSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      // Unmount before callback resolves
      const { unmount } = renderHook(() =>
        useGpsLocation({ acquisitionOptions: { geolocation } })
      );
      let pendingPromise!: Promise<void>;
      act(() => {
        // Trigger without awaiting because callback won't fire until after unmount
        const btnHook = unmount;
        void btnHook;
      });

      const unmountCase = renderHook(() =>
        useGpsLocation({ acquisitionOptions: { geolocation } })
      );
      act(() => {
        pendingPromise = unmountCase.result.current.requestGpsLocation();
      });
      unmount();
      unmountCase.unmount();

      await act(async () => {
        pendingCallback(makePosition({ accuracy: 15 }));
        await pendingPromise;
      });
      expect(consoleErrorSpy).not.toHaveBeenCalled();

      // Superseded by newer manual selection before old GPS callback fires
      let staleCallback!: PositionCallback;
      const slowGeo: GeolocationLike = {
        getCurrentPosition: jest.fn((success) => {
          staleCallback = success;
        }),
      };
      const { result } = renderHook(() =>
        useGpsLocation({ acquisitionOptions: { geolocation: slowGeo } })
      );

      let stalePromise!: Promise<void>;
      act(() => {
        stalePromise = result.current.requestGpsLocation();
      });

      const manualChoice: ManualUserLocation = {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: null,
        city: "Bengaluru",
      };

      act(() => {
        result.current.selectManualLocation(manualChoice);
      });

      await act(async () => {
        staleCallback(makePosition({ latitude: 28.6139, longitude: 77.209, accuracy: 10 }));
        await stalePromise;
      });

      expect(result.current.selectedLocation).toEqual(manualChoice);
    });

    it("20. supports switching between manual and GPS and preserves valid manual selection if GPS retry fails", async () => {
      let shouldFailNextGps = true;
      const geolocation: GeolocationLike = {
        getCurrentPosition: jest.fn((success, error) => {
          if (shouldFailNextGps) {
            error?.(makePositionError(1, "Permission denied"));
            return;
          }
          success(makePosition({ latitude: 28.6139, longitude: 77.209, accuracy: 12 }));
        }),
      };
      const permissions: PermissionsLike = {
        query: jest.fn().mockResolvedValue({ state: "denied" }),
      };

      const manualLocation: UserLocation = {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 19.076,
        longitude: 72.8777,
        accuracyMeters: null,
        city: "Mumbai",
        state: "Maharashtra",
        country: "India",
      };

      const { result } = renderHook(() =>
        useGpsLocation({
          acquisitionOptions: { geolocation, permissions },
        })
      );

      // Select manual city
      act(() => {
        result.current.selectManualLocation(manualLocation);
      });
      expect(result.current.selectedLocation).toEqual(manualLocation);
      expect(result.current.canRetryGps).toBe(true);

      // Failed GPS retry must NOT erase existing valid manual location
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.gpsStatus).toBe("error");
      expect(result.current.error?.code).toBe("PERMISSION_DENIED");
      expect(result.current.selectedLocation).toEqual(manualLocation);

      // Successful GPS retry replaces manual selection with validated GPS location
      shouldFailNextGps = false;
      await act(async () => {
        await result.current.requestGpsLocation();
      });
      expect(result.current.gpsStatus).toBe("success");
      expect(result.current.error).toBeNull();
      expect(result.current.selectedLocation).toEqual({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 12,
      });
    });

    it("handles unsupported acquireGpsLocation, rejected Permissions query, unknown error codes, and initialManualLocation UI preservation", async () => {
      const unsupportedResult = await acquireGpsLocation({ geolocation: null });
      expect(unsupportedResult.ok).toBe(false);
      if (!unsupportedResult.ok) {
        expect(unsupportedResult.error.code).toBe("GEOLOCATION_UNSUPPORTED");
      }

      const rejectedPermissions: PermissionsLike = {
        query: jest.fn().mockRejectedValue(new Error("Permissions API unavailable")),
      };
      const unknownErrorGeo: GeolocationLike = {
        getCurrentPosition: jest.fn((_s, error) => {
          error?.(makePositionError(1, "Denied"));
        }),
      };
      const deniedFallback = await acquireGpsLocation({
        geolocation: unknownErrorGeo,
        permissions: rejectedPermissions,
      });
      expect(deniedFallback.ok).toBe(false);
      if (!deniedFallback.ok) {
        expect(deniedFallback.error.code).toBe("PERMISSION_NOT_GRANTED");
      }

      const strangeCodeGeo: GeolocationLike = {
        getCurrentPosition: jest.fn((_s, error) => {
          error?.(makePositionError(99, "Unexpected error"));
        }),
      };
      const strangeResult = await acquireGpsLocation({ geolocation: strangeCodeGeo });
      expect(strangeResult.ok).toBe(false);
      if (!strangeResult.ok) {
        expect(strangeResult.error.code).toBe("UNKNOWN_GEOLOCATION_ERROR");
      }

      const initialManual: ManualUserLocation = {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 13.0827,
        longitude: 80.2707,
        accuracyMeters: null,
        city: "Chennai",
      };
      const failingGeo: GeolocationLike = {
        getCurrentPosition: jest.fn((_s, error) => {
          error?.(makePositionError(3, "Timeout"));
        }),
      };

      render(
        <GpsLocationControl
          initialManualLocation={initialManual}
          acquisitionOptions={{ geolocation: failingGeo, permissions: null }}
        />
      );
      expect(screen.getByRole("status")).toHaveTextContent(/Chennai/);

      fireEvent.click(
        screen.getByRole("button", { name: /Use Current GPS Location/i })
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(/timed out/i);
      expect(screen.getByText(/Keeping your current selection: Chennai/i)).toBeInTheDocument();
    });
  });
});
