"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { idbGet, idbPut, storageAvailable } from "@/lib/client/idb";

/**
 * Small data loader: keeps the last result per key in memory (so going back
 * to a screen paints at once) and on this device (so screens open offline),
 * reloads on focus, on reconnect and whenever a save announces new data.
 * The device copy belongs to the signed-in account and is deleted on
 * sign-out or when access is removed.
 */
const memory = new Map<string, unknown>();
export const DATA_CHANGED_EVENT = "ra:data-changed";

let cacheUser: string | null = null;
/** Which account's device copy to use (set by the app shell). */
export function setLoaderAccount(userId: string | null) {
  if (userId !== cacheUser) memory.clear();
  cacheUser = userId;
}
export const cacheDbName = (userId: string) => `record-am-cache-${userId}`;

/** Tell every open screen to reload (after a save). */
export function announceDataChanged() {
  window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
}

export function clearLoaderMemory() {
  memory.clear();
}

type Stored<T> = { data: T; savedAt: string };

/**
 * Loads data a screen will need and keeps it on this device, so the screen
 * opens offline even if it wasn't visited while online. Skips keys already
 * loaded in this visit; failures are ignored (the screen will try itself).
 */
export async function warmLoader(key: string, load: () => Promise<unknown>) {
  if (memory.has(key)) return;
  try {
    const result = await load();
    if (memory.has(key)) return;
    memory.set(key, result);
    writeDevice(key, result);
  } catch {
    /* offline: nothing to do */
  }
}

async function readDevice<T>(key: string): Promise<Stored<T> | undefined> {
  if (!cacheUser || !storageAvailable()) return undefined;
  try {
    return await idbGet<Stored<T>>(cacheDbName(cacheUser), key);
  } catch {
    return undefined;
  }
}
function writeDevice(key: string, data: unknown) {
  if (!cacheUser || !storageAvailable()) return;
  void idbPut(cacheDbName(cacheUser), key, { data, savedAt: new Date().toISOString() }).catch(() => undefined);
}

export function useLoader<T>(key: string | null, load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(() => (key ? (memory.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** When the shown data came from this device rather than the server: when it was saved. */
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  // Only the newest request may change the screen: an older answer arriving
  // late (e.g. one started before a sync finished) would show stale figures.
  const seq = useRef(0);

  const run = useCallback(async () => {
    if (!key) return;
    const mine = ++seq.current;
    setLoading(true);
    try {
      const result = await loadRef.current();
      if (mine !== seq.current) return;
      memory.set(key, result);
      writeDevice(key, result);
      setData(result);
      setSavedAt(null);
      setError(null);
    } catch (err) {
      if (mine !== seq.current) return;
      const stored = memory.has(key) ? undefined : await readDevice<T>(key);
      if (mine !== seq.current) return;
      if (stored) {
        memory.set(key, stored.data);
        setData(stored.data);
        setSavedAt(stored.savedAt);
        setError(null);
      } else if (memory.has(key)) {
        // Keep showing what's on screen; just say it couldn't refresh.
        setSavedAt((s) => s ?? new Date().toISOString());
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : "Couldn't load this. Check your connection.");
      }
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    const inMemory = memory.get(key) as T | undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(inMemory);
    // Paint from the device copy at once, then ask the server.
    if (inMemory === undefined)
      void readDevice<T>(key).then((stored) => {
        if (alive && stored && !memory.has(key)) setData(stored.data);
      });
    void run();
    const onChange = () => void run();
    const onVisible = () => document.visibilityState === "visible" && void run();
    window.addEventListener(DATA_CHANGED_EVENT, onChange);
    window.addEventListener("online", onChange);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.removeEventListener(DATA_CHANGED_EVENT, onChange);
      window.removeEventListener("online", onChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, run]);

  return { data, error, loading, reload: run, savedAt };
}
