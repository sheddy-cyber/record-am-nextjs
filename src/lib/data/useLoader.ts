"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Small data loader: keeps the last result per key (so going back to a screen
 * paints at once), reloads on focus and whenever a save announces new data.
 */
const memory = new Map<string, unknown>();
export const DATA_CHANGED_EVENT = "ra:data-changed";

/** Tell every open screen to reload (after a save). */
export function announceDataChanged() {
  window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
}

export function clearLoaderMemory() {
  memory.clear();
}

export function useLoader<T>(key: string | null, load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(() => (key ? (memory.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const run = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    try {
      const result = await loadRef.current();
      memory.set(key, result);
      setData(result);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load this. Check your connection.");
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    if (!key) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(memory.get(key) as T | undefined);
    void run();
    const onChange = () => void run();
    const onVisible = () => document.visibilityState === "visible" && void run();
    window.addEventListener(DATA_CHANGED_EVENT, onChange);
    window.addEventListener("online", onChange);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(DATA_CHANGED_EVENT, onChange);
      window.removeEventListener("online", onChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, run]);

  return { data, error, loading, reload: run };
}
