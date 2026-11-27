import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { CitySearchControl } from "@/frontend/components/location/CitySearchControl";
import {
  CITY_SEARCH_DEBOUNCE_MS,
  useCitySearch,
} from "@/frontend/hooks/useCitySearch";
import { fetchCitySuggestions } from "@/frontend/services/city-search.client";
import { useGpsLocation } from "@/frontend/hooks/useGpsLocation";
import type { CitySearchCandidate } from "@/shared/types/location";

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

describe("P1-B B4: City Search Client, Hook & Accessible UI", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("Group D — Search behaviour & concurrency (Scenarios 17–21)", () => {
    it("17. debounces requests by 300 ms and does not search before debounce elapses", async () => {
      jest.useFakeTimers();
      const searchFn = jest.fn().mockResolvedValue({
        status: "ok",
        candidates: [DELHI_CANDIDATE],
      });

      const { result } = renderHook(() =>
        useCitySearch({ searchFn })
      );

      expect(CITY_SEARCH_DEBOUNCE_MS).toBe(300);

      act(() => {
        result.current.setQuery("De");
      });
      act(() => {
        jest.advanceTimersByTime(150);
      });
      act(() => {
        result.current.setQuery("Delhi");
      });
      act(() => {
        jest.advanceTimersByTime(299);
      });

      expect(searchFn).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(1);
      });

      expect(searchFn).toHaveBeenCalledTimes(1);
      expect(searchFn).toHaveBeenCalledWith(
        "Delhi",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
      expect(result.current.candidates).toEqual([DELHI_CANDIDATE]);
    });

    it("18. prevents duplicate identical in-flight requests", async () => {
      jest.useFakeTimers();
      let resolveInFlight!: (val: {
        status: "ok";
        candidates: CitySearchCandidate[];
      }) => void;
      const searchFn = jest.fn(
        () =>
          new Promise<{ status: "ok"; candidates: CitySearchCandidate[] }>(
            (resolve) => {
              resolveInFlight = resolve;
            }
          )
      );

      const { result } = renderHook(() => useCitySearch({ searchFn }));

      act(() => {
        result.current.setQuery("Delhi");
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(searchFn).toHaveBeenCalledTimes(1);

      // Whitespace-only or identical query while "Delhi" is still in flight
      act(() => {
        result.current.setQuery("  Delhi  ");
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      expect(searchFn).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveInFlight({ status: "ok", candidates: [DELHI_CANDIDATE] });
      });
      expect(result.current.candidates).toEqual([DELHI_CANDIDATE]);
    });

    it("19. ignores stale out-of-order responses from earlier searches", async () => {
      jest.useFakeTimers();
      let resolveFirst!: (val: {
        status: "ok";
        candidates: CitySearchCandidate[];
      }) => void;
      let resolveSecond!: (val: {
        status: "ok";
        candidates: CitySearchCandidate[];
      }) => void;

      let callIndex = 0;
      const searchFn = jest.fn(() => {
        callIndex += 1;
        return new Promise<{ status: "ok"; candidates: CitySearchCandidate[] }>(
          (resolve) => {
            if (callIndex === 1) resolveFirst = resolve;
            else resolveSecond = resolve;
          }
        );
      });

      const { result } = renderHook(() => useCitySearch({ searchFn }));

      act(() => {
        result.current.setQuery("De");
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      act(() => {
        result.current.setQuery("Pune");
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      expect(searchFn).toHaveBeenCalledTimes(2);

      // Newer response ("Pune") arrives first
      await act(async () => {
        resolveSecond({ status: "ok", candidates: [PUNE_CANDIDATE] });
      });
      expect(result.current.candidates).toEqual([PUNE_CANDIDATE]);

      // Obsolete first response ("De") arrives late without aborting cleanly -> ignored
      await act(async () => {
        resolveFirst({ status: "ok", candidates: [DELHI_CANDIDATE] });
      });
      expect(result.current.candidates).toEqual([PUNE_CANDIDATE]);
    });

    it("20. cancels in-flight AbortController signal when superseded or unmounted", async () => {
      jest.useFakeTimers();
      const signals: AbortSignal[] = [];
      const searchFn = jest.fn(
        (_query: string, opts?: { signal?: AbortSignal }) => {
          if (opts?.signal) {
            signals.push(opts.signal);
          }
          return new Promise<never>(() => undefined);
        }
      );

      const { result, unmount } = renderHook(() => useCitySearch({ searchFn }));

      act(() => {
        result.current.setQuery("Delhi");
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(signals).toHaveLength(1);
      expect(signals[0].aborted).toBe(false);

      // Superseding query aborts previous request immediately
      act(() => {
        result.current.setQuery("Mumbai");
      });
      expect(signals[0].aborted).toBe(true);

      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(signals).toHaveLength(2);
      expect(signals[1].aborted).toBe(false);

      // Unmount aborts active request
      unmount();
      expect(signals[1].aborted).toBe(true);
    });

    it("21. clearing query resets suggestions and cancels pending debounced/in-flight search", async () => {
      jest.useFakeTimers();
      let capturedSignal: AbortSignal | undefined;
      const searchFn = jest.fn(
        (_q: string, opts?: { signal?: AbortSignal }) => {
          capturedSignal = opts?.signal;
          return Promise.resolve({
            status: "ok" as const,
            candidates: [DELHI_CANDIDATE],
          });
        }
      );

      const { result } = renderHook(() => useCitySearch({ searchFn }));

      act(() => {
        result.current.setQuery("Delhi");
      });
      await act(async () => {
        jest.advanceTimersByTime(300);
      });
      expect(result.current.candidates).toEqual([DELHI_CANDIDATE]);

      // Start new search then clear before debounce finishes
      act(() => {
        result.current.setQuery("Pune");
      });
      act(() => {
        result.current.clearSearch();
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(searchFn).toHaveBeenCalledTimes(1);
      expect(result.current.query).toBe("");
      expect(result.current.status).toBe("idle");
      expect(result.current.candidates).toEqual([]);
      expect(capturedSignal?.aborted).toBe(false);
    });
  });

  describe("Group E — UI and accessibility (Scenarios 22–26)", () => {
    it("22. displays accessible loading announcement while fetching suggestions", async () => {
      jest.useFakeTimers();
      const searchFn = jest.fn(
        () => new Promise<{ status: "ok"; candidates: CitySearchCandidate[] }>(() => undefined)
      );

      render(<CitySearchControl searchOptions={{ searchFn }} />);

      const combobox = screen.getByRole("combobox", {
        name: /Search City/i,
      });
      fireEvent.change(combobox, { target: { value: "Delhi" } });

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      expect(screen.getByRole("status")).toHaveTextContent(/searching/i);
    });

    it("23. renders accessible empty state when no matching cities are found", async () => {
      jest.useFakeTimers();
      const searchFn = jest.fn().mockResolvedValue({
        status: "empty",
        candidates: [],
      });

      render(<CitySearchControl searchOptions={{ searchFn }} />);
      fireEvent.change(screen.getByRole("combobox", { name: /Search City/i }), {
        target: { value: "Zzzznocity" },
      });

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent(/no matching cities/i);
      });
    });

    it("24. renders accessible error alert when provider/search fails", async () => {
      jest.useFakeTimers();
      const searchFn = jest.fn().mockResolvedValue({
        status: "unavailable",
        candidates: [],
        reason: "City search service is temporarily unavailable.",
      });

      render(<CitySearchControl searchOptions={{ searchFn }} />);
      fireEvent.change(screen.getByRole("combobox", { name: /Search City/i }), {
        target: { value: "Delhi" },
      });

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(/temporarily unavailable/i);
      });
    });

    it("25. supports keyboard ArrowDown, ArrowUp, Enter selection, and Escape dismissal with combobox semantics", async () => {
      jest.useFakeTimers();
      const searchFn = jest.fn().mockResolvedValue({
        status: "ok",
        candidates: [DELHI_CANDIDATE, PUNE_CANDIDATE],
      });
      const onCandidateSelect = jest.fn();

      render(
        <CitySearchControl
          onCandidateSelect={onCandidateSelect}
          searchOptions={{ searchFn }}
        />
      );

      const input = screen.getByRole("combobox", { name: /Search City/i });
      expect(input).toHaveAttribute("aria-autocomplete", "list");
      expect(input).toHaveAttribute("aria-expanded", "false");

      fireEvent.change(input, { target: { value: "Pu" } });
      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      await waitFor(() => {
        expect(screen.getByRole("listbox")).toBeInTheDocument();
      });
      expect(input).toHaveAttribute("aria-expanded", "true");

      // Navigate down -> first, down -> second ("Pune"), up -> first ("New Delhi"), down -> second ("Pune"), Enter selects Pune
      fireEvent.keyDown(input, { key: "ArrowDown" });
      fireEvent.keyDown(input, { key: "ArrowDown" });
      fireEvent.keyDown(input, { key: "ArrowUp" });
      fireEvent.keyDown(input, { key: "ArrowDown" });

      const options = screen.getAllByRole("option");
      expect(options[1]).toHaveAttribute("aria-selected", "true");

      // Escape dismisses listbox without selecting
      fireEvent.keyDown(input, { key: "Escape" });
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(onCandidateSelect).not.toHaveBeenCalled();

      // Re-open with ArrowDown and press Enter
      fireEvent.keyDown(input, { key: "ArrowDown" });
      expect(screen.getByRole("listbox")).toBeInTheDocument();
      fireEvent.keyDown(input, { key: "ArrowDown" });
      fireEvent.keyDown(input, { key: "Enter" });

      expect(onCandidateSelect).toHaveBeenCalledTimes(1);
      expect(onCandidateSelect).toHaveBeenCalledWith(PUNE_CANDIDATE);
    });

    it("26. supports explicit candidate click selection", async () => {
      jest.useFakeTimers();
      const searchFn = jest.fn().mockResolvedValue({
        status: "ok",
        candidates: [DELHI_CANDIDATE, PUNE_CANDIDATE],
      });
      const onCandidateSelect = jest.fn();

      render(
        <CitySearchControl
          onCandidateSelect={onCandidateSelect}
          searchOptions={{ searchFn }}
        />
      );

      fireEvent.change(screen.getByRole("combobox", { name: /Search City/i }), {
        target: { value: "Delhi" },
      });

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      const delhiOption = await screen.findByRole("option", {
        name: /New Delhi/i,
      });
      fireEvent.click(delhiOption);

      expect(onCandidateSelect).toHaveBeenCalledTimes(1);
      expect(onCandidateSelect).toHaveBeenCalledWith(DELHI_CANDIDATE);
      expect(screen.getByRole("status")).toHaveTextContent(/New Delhi/i);
    });
  });

  describe("Group F (Frontend/Integration) — B5 Handoff & GPS Independence (Scenario 30)", () => {
    it("30. produces intermediate B5 candidate contract without coords while preserving active GPS location", async () => {
      jest.useFakeTimers();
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
      const activeGps = gpsHook.current.selectedLocation;
      expect(activeGps).toEqual({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 15,
      });

      // Manual city search failure & clear must never erase active GPS location
      const failingSearchFn = jest.fn().mockResolvedValue({
        status: "unavailable",
        candidates: [],
      });
      const onCandidateSelect = jest.fn();
      const onSwitchToGps = jest.fn();

      render(
        <CitySearchControl
          onCandidateSelect={onCandidateSelect}
          onSwitchToGps={onSwitchToGps}
          searchOptions={{ searchFn: failingSearchFn }}
        />
      );

      fireEvent.change(screen.getByRole("combobox", { name: /Search City/i }), {
        target: { value: "Delhi" },
      });
      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      expect(gpsHook.current.selectedLocation).toEqual(activeGps);

      // Clear & switch back to GPS
      fireEvent.click(screen.getByRole("button", { name: /Clear city search/i }));
      expect(gpsHook.current.selectedLocation).toEqual(activeGps);

      fireEvent.click(screen.getByRole("button", { name: /Use GPS Instead/i }));
      expect(onSwitchToGps).toHaveBeenCalledTimes(1);

      // Verify candidate client validates query before fetch and preserves B5 intermediate contract
      const makeMockResponse = (
        payload: unknown,
        status = 200,
        rejectJson = false
      ) =>
        ({
          ok: status >= 200 && status < 300,
          status,
          json: rejectJson
            ? jest.fn().mockRejectedValue(new Error("Invalid JSON"))
            : jest.fn().mockResolvedValue(payload),
        }) as unknown as Response;

      const mockFetch = jest.fn().mockResolvedValue(
        makeMockResponse({
          ok: true,
          data: {
            query: "Pune",
            status: "ok",
            candidates: [PUNE_CANDIDATE],
          },
        })
      ) as unknown as typeof fetch;

      const clientRes = await fetchCitySuggestions("Pune", { fetchImpl: mockFetch });
      expect(clientRes.status).toBe("ok");
      expect(clientRes.candidates[0]).toEqual({
        eLoc: "PUN001",
        cityName: "Pune",
        state: "Maharashtra",
        district: "Pune",
        displayAddress: "Pune, Maharashtra",
        source: "manual",
      });
      expect("latitude" in clientRes.candidates[0]).toBe(false);
      expect("longitude" in clientRes.candidates[0]).toBe(false);
      expect("accuracyMeters" in clientRes.candidates[0]).toBe(false);
    });

    it("handles query validation, client abort/timeout/errors, and hook short/overlong/rejected cases cleanly", async () => {
      jest.useFakeTimers();

      const makeMockResponse = (
        payload: unknown,
        status = 200,
        rejectJson = false
      ) =>
        ({
          ok: status >= 200 && status < 300,
          status,
          json: rejectJson
            ? jest.fn().mockRejectedValue(new Error("Invalid JSON"))
            : jest.fn().mockResolvedValue(payload),
        }) as unknown as Response;

      // Client rejects invalid queries before fetch
      const unusedFetch = jest.fn() as unknown as typeof fetch;
      await expect(
        fetchCitySuggestions("a", { fetchImpl: unusedFetch })
      ).rejects.toThrow();
      expect(unusedFetch).not.toHaveBeenCalled();

      // Client handles pre-aborted external signal without fetch
      const preAborted = new AbortController();
      preAborted.abort();
      const abortedRes = await fetchCitySuggestions("Delhi", {
        fetchImpl: unusedFetch,
        signal: preAborted.signal,
      });
      expect(abortedRes.aborted).toBe(true);
      expect(unusedFetch).not.toHaveBeenCalled();

      // Client handles timeout abort, HTTP error, invalid JSON, and malformed payload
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
      const timeoutPromise = fetchCitySuggestions("Delhi", {
        fetchImpl: abortFetch,
        timeoutMs: 100,
      });
      jest.advanceTimersByTime(100);
      const timeoutRes = await timeoutPromise;
      expect(timeoutRes.status).toBe("unavailable");
      expect(timeoutRes.reason).toMatch(/timed out/i);

      const errFetch = jest
        .fn()
        .mockResolvedValue(makeMockResponse({}, 500)) as unknown as typeof fetch;
      expect(
        (await fetchCitySuggestions("Delhi", { fetchImpl: errFetch })).status
      ).toBe("unavailable");

      const badJsonFetch = jest
        .fn()
        .mockResolvedValue(makeMockResponse(null, 200, true)) as unknown as typeof fetch;
      expect(
        (await fetchCitySuggestions("Delhi", { fetchImpl: badJsonFetch })).status
      ).toBe("invalid_response");

      const badShapeFetch = jest
        .fn()
        .mockResolvedValue(makeMockResponse({ ok: false })) as unknown as typeof fetch;
      expect(
        (await fetchCitySuggestions("Delhi", { fetchImpl: badShapeFetch })).status
      ).toBe("invalid_response");

      // Mid-flight external abort, network error, and defensive candidate filtering
      const externalCtrl = new AbortController();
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
      const midPromise = fetchCitySuggestions("Delhi", {
        fetchImpl: midAbortFetch,
        signal: externalCtrl.signal,
      });
      externalCtrl.abort();
      expect((await midPromise).aborted).toBe(true);

      const netErrFetch = jest
        .fn()
        .mockRejectedValue(new Error("ECONNRESET")) as unknown as typeof fetch;
      const netErrRes = await fetchCitySuggestions("Delhi", {
        fetchImpl: netErrFetch,
      });
      expect(netErrRes.status).toBe("unavailable");
      expect(netErrRes.reason).toMatch(/unable to reach/i);

      const dirtyCandidatesFetch = jest.fn().mockResolvedValue(
        makeMockResponse({
          ok: true,
          data: {
            status: "ok",
            candidates: [
              null,
              { eLoc: "", cityName: "Bad", source: "manual" },
              { eLoc: "38FD1E", cityName: "New Delhi", source: "gps" },
              DELHI_CANDIDATE,
            ],
          },
        })
      ) as unknown as typeof fetch;
      const filteredRes = await fetchCitySuggestions("Delhi", {
        fetchImpl: dirtyCandidatesFetch,
      });
      expect(filteredRes.candidates).toEqual([DELHI_CANDIDATE]);

      // Hook validates short & >45 chars, handles aborted return, default error fallback, and rejects cleanly
      const rejectingSearchFn = jest
        .fn()
        .mockRejectedValueOnce(new Error("boom"))
        .mockResolvedValueOnce({ status: "unavailable", candidates: [], aborted: true })
        .mockResolvedValueOnce({ status: "unavailable", candidates: [] });
      const { result } = renderHook(() =>
        useCitySearch({ searchFn: rejectingSearchFn, debounceMs: 50 })
      );

      act(() => {
        result.current.setQuery("D");
      });
      expect(result.current.status).toBe("validating");
      expect(result.current.validationError).toMatch(/at least 2/i);

      act(() => {
        result.current.setQuery("A".repeat(46));
      });
      expect(result.current.status).toBe("validating");
      expect(result.current.validationError).toMatch(/45 characters/i);

      act(() => {
        result.current.setQuery("Delhi");
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
      expect(result.current.status).toBe("error");

      act(() => {
        result.current.setQuery("Mumbai");
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
      expect(result.current.status).toBe("loading");

      act(() => {
        result.current.setQuery("Pune");
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
      expect(result.current.status).toBe("error");
      expect(result.current.searchError).toMatch(/unable to load/i);

      // Client non-array candidates and unknown status fallback
      const unknownStatusFetch = jest.fn().mockResolvedValue(
        makeMockResponse({
          ok: true,
          data: { status: "weird", candidates: "bad-array" },
        })
      ) as unknown as typeof fetch;
      const unknownRes = await fetchCitySuggestions("Pune", {
        fetchImpl: unknownStatusFetch,
      });
      expect(unknownRes.status).toBe("invalid_response");
      expect(unknownRes.candidates).toEqual([]);

      // UI single-candidate subtitle fallback & keyboard edge keys (ArrowDown when empty, Enter/ArrowUp when closed)
      const fallbackCandidate: CitySearchCandidate = {
        eLoc: "IND001",
        cityName: "Indore",
        source: "manual",
      };
      const singleSearchFn = jest.fn().mockResolvedValue({
        status: "ok",
        candidates: [fallbackCandidate],
      });
      render(<CitySearchControl searchOptions={{ searchFn: singleSearchFn, debounceMs: 50 }} />);
      const box = screen.getByRole("combobox", { name: /Search City/i });
      fireEvent.keyDown(box, { key: "ArrowDown" });
      fireEvent.keyDown(box, { key: "ArrowUp" });
      fireEvent.keyDown(box, { key: "Enter" });

      fireEvent.change(box, { target: { value: "Ind" } });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
      expect(await screen.findByText(/1 city found/i)).toBeInTheDocument();
      expect(screen.getByRole("option")).toHaveTextContent(/India/);
      fireEvent.keyDown(box, { key: "Enter" });
      fireEvent.keyDown(box, { key: "ArrowUp" });
      expect(screen.getByRole("option")).toHaveAttribute("aria-selected", "true");
    });
  });
});
