"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Reads/writes a string in localStorage without setState-in-effect: SSR renders `initial`, the client re-renders with the stored value. */
export function useLocalStorage(key: string, initial: string): [string, (v: string) => void] {
  const evt = `iip-ls:${key}`;
  const subscribe = useCallback(
    (cb: () => void) => {
      window.addEventListener("storage", cb);
      window.addEventListener(evt, cb);
      return () => {
        window.removeEventListener("storage", cb);
        window.removeEventListener(evt, cb);
      };
    },
    [evt],
  );
  const get = useCallback(() => {
    try {
      return localStorage.getItem(key) ?? initial;
    } catch {
      return initial;
    }
  }, [key, initial]);
  const value = useSyncExternalStore(subscribe, get, () => initial);
  const set = useCallback(
    (v: string) => {
      try {
        localStorage.setItem(key, v);
      } catch {
        /* storage unavailable */
      }
      window.dispatchEvent(new Event(evt));
    },
    [key, evt],
  );
  return [value, set];
}

const noop = () => () => {};
/** True after hydration, without an effect. */
export function useIsClient() {
  return useSyncExternalStore(noop, () => true, () => false);
}
