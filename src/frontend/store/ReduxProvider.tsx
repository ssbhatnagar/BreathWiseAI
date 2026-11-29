"use client";

import { useEffect, type ReactNode } from "react";
import { Provider } from "react-redux";
import { loadPersistedMvpState } from "./persistence";
import { HYDRATE_PERSISTED_STATE, MARK_CLIENT_HYDRATED } from "./slices";
import {
  appStore,
  initClientPersistence,
  markHydrationComplete,
} from "./store";

export interface ReduxProviderProps {
  children: ReactNode;
}

/**
 * Mounts the global Redux Toolkit store and safely hydrates persisted client-side state
 * after initial render so server and client HTML always match on load.
 */
export function ReduxProvider({ children }: ReduxProviderProps) {
  useEffect(() => {
    try {
      initClientPersistence();
      const persisted = loadPersistedMvpState();
      if (persisted) {
        appStore.dispatch(HYDRATE_PERSISTED_STATE(persisted));
      } else {
        appStore.dispatch(MARK_CLIENT_HYDRATED());
      }
    } catch {
      appStore.dispatch(MARK_CLIENT_HYDRATED());
    } finally {
      markHydrationComplete();
    }
  }, []);

  return <Provider store={appStore}>{children}</Provider>;
}
