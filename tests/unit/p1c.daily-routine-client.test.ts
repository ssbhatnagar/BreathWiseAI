import { renderHook, act, waitFor } from "@testing-library/react";
import { useDailyRoutinePlan } from "@/frontend/hooks/useDailyRoutinePlan";
import { fetchDailyRoutinePlan } from "@/frontend/services/daily-routine.client";

describe("P1-C Phase 3: Daily Routine Client Fetcher", () => {
  it("handles pre-aborted signals, timeouts, network errors, invalid JSON, error envelopes, and malformed responses", async () => {
    const aborted = new AbortController();
    aborted.abort();
    const abortedRes = await fetchDailyRoutinePlan({}, { signal: aborted.signal });
    expect(abortedRes).toEqual({
      ok: false,
      kind: "aborted",
      reason: "Daily routine lookup cancelled.",
    });

    const badJsonRes = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => {
            throw new SyntaxError("bad json");
          },
        }) as unknown as typeof fetch,
      }
    );
    expect(badJsonRes.ok).toBe(false);
    if (!badJsonRes.ok) {
      expect(badJsonRes.kind).toBe("provider_error");
    }

    const fallbackErrRes = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: false,
          json: async () => ({ ok: false }),
        }) as unknown as typeof fetch,
      }
    );
    expect(fallbackErrRes.ok).toBe(false);

    const malformedRes = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ ok: true, data: { engineVersion: "wrong" } }),
        }) as unknown as typeof fetch,
      }
    );
    expect(malformedRes.ok).toBe(false);

    const netErrRes = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest
          .fn()
          .mockRejectedValue(new Error("ECONNREFUSED")) as unknown as typeof fetch,
      }
    );
    expect(netErrRes).toEqual({
      ok: false,
      kind: "network_error",
      reason: "Unable to connect to daily routine service.",
    });

    const msgErrRes = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: false,
          json: async () => ({
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Custom server validation error" },
          }),
        }) as unknown as typeof fetch,
      }
    );
    expect(msgErrRes).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "Custom server validation error",
    });

    const externalAbortMidFlight = new AbortController();
    const midAbortPromise = fetchDailyRoutinePlan(
      {},
      {
        signal: externalAbortMidFlight.signal,
        fetchImpl: jest.fn(
          (_url: RequestInfo | URL, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
            })
        ) as unknown as typeof fetch,
      }
    );
    externalAbortMidFlight.abort();
    expect(await midAbortPromise).toEqual({
      ok: false,
      kind: "aborted",
      reason: "Daily routine lookup cancelled.",
    });

    const nonObjectPayload = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ ok: true, data: null }),
        }) as unknown as typeof fetch,
      }
    );
    expect(nonObjectPayload.ok).toBe(false);

    jest.useFakeTimers();
    try {
      const fetchNever = jest.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          })
      );
      const pending = fetchDailyRoutinePlan(
        {},
        { fetchImpl: fetchNever as unknown as typeof fetch, timeoutMs: 25 }
      );
      jest.advanceTimersByTime(30);
      const timeoutRes = await pending;
      expect(timeoutRes).toEqual({
        ok: false,
        kind: "network_error",
        reason: "Daily routine request timed out.",
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("useDailyRoutinePlan ignores aborted outcomes and unmounted completions cleanly", async () => {
    const fetchAborted = jest.fn().mockResolvedValue({
      ok: false,
      kind: "aborted",
      reason: "Cancelled",
    });
    const { result, unmount } = renderHook(() =>
      useDailyRoutinePlan({ fetchPlanFn: fetchAborted })
    );

    await waitFor(() => {
      expect(fetchAborted).toHaveBeenCalledTimes(1);
    });
    expect(result.current.status).toBe("loading");

    let resolveLater!: (val: Awaited<ReturnType<typeof fetchDailyRoutinePlan>>) => void;
    const pendingFetch = jest.fn(
      () =>
        new Promise<Awaited<ReturnType<typeof fetchDailyRoutinePlan>>>((resolve) => {
          resolveLater = resolve;
        })
    );
    const hookB = renderHook(() =>
      useDailyRoutinePlan({ fetchPlanFn: pendingFetch })
    );
    hookB.unmount();
    await act(async () => {
      resolveLater({
        ok: false,
        kind: "network_error",
        reason: "late error",
      });
    });
    unmount();
  });
});
