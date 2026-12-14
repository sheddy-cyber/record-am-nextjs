"use client";

// Home's eye button: hide today's amounts from people looking over your
// shoulder. Remembered per business on this device, as on the phone
// (store/dashboardStore.ts, same keys).
import { useSyncExternalStore } from "react";

const KEY = "record-am:dashboard:revenue-visible";
const keyFor = (businessId: string) => `${KEY}:${businessId}`;
const listeners = new Set<() => void>();

function read(businessId: string): boolean {
  try {
    const stored = localStorage.getItem(keyFor(businessId)) ?? localStorage.getItem(KEY);
    return stored === null ? true : stored === "true";
  } catch {
    return true;
  }
}

export function setAmountsVisible(businessId: string, visible: boolean) {
  try {
    localStorage.setItem(KEY, String(visible));
    localStorage.setItem(keyFor(businessId), String(visible));
  } catch {
    /* this visit only */
  }
  for (const l of listeners) l();
}

export function useAmountsVisible(businessId: string): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => read(businessId),
    () => true,
  );
}
