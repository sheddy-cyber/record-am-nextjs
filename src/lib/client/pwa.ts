"use client";

import { useSyncExternalStore } from "react";

// ─── Shared state (one per page) ─────────────────────────────────────────────
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type PwaState = {
  /** The browser's own install prompt, when it offers one (Chrome, Edge, Android). */
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
  /** A new version has been downloaded and is waiting. */
  updateReady: boolean;
};

let state: PwaState = { installEvent: null, installed: false, updateReady: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const SERVER: PwaState = { installEvent: null, installed: false, updateReady: false };

export function usePwa(): PwaState {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// The install event can fire before React mounts, so listen as soon as this loads.
if (typeof window !== "undefined") {
  state = { ...state, installed: isStandalone() };
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show our own button
    set({ installEvent: e as BeforeInstallPromptEvent });
  });
  window.addEventListener("appinstalled", () => set({ installed: true, installEvent: null }));
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const ev = state.installEvent;
  if (!ev) return "unavailable";
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  set({ installEvent: null, installed: outcome === "accepted" || state.installed });
  return outcome;
}

/** Which manual instructions fit this browser when there is no install prompt. */
export type InstallHelp = "ios" | "safari-mac" | "firefox" | "samsung" | "other";
export function installHelp(): InstallHelp {
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (iOS) return "ios";
  if (/SamsungBrowser/.test(ua)) return "samsung";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return "safari-mac";
  return "other";
}

// ─── Service worker ──────────────────────────────────────────────────────────
let registered = false;
let reloading = false;

/** Pages of the web app the worker keeps for offline use (shell only, no data). */
export const APP_ROUTES = [
  "/app",
  "/app/sales",
  "/app/sales/new",
  "/app/stock",
  "/app/stock/new",
  "/app/stock/edit",
  "/app/stock/damage",
  "/app/stock/history",
  "/app/stock/rapid",
  "/app/import",
  "/app/debts",
  "/app/debts/new",
  "/app/debts/pay",
  "/app/market-list",
  "/app/notifications",
  "/app/expenses",
  "/app/expenses/new",
  "/app/balance",
  "/app/analytics",
  "/app/analytics/products",
  "/app/more",
  "/app/sync",
  "/app/team",
  "/app/team/member",
  "/app/branches",
  "/app/settings",
  "/app/profile",
  "/app/appearance",
  "/app/about",
  "/app/customers",
  "/app/customers/view",
  "/app/customers/edit",
  "/app/suppliers",
  "/app/purchases",
  "/app/purchases/new",
  "/app/suppliers/view",
  "/app/suppliers/edit",
];

export function registerServiceWorker() {
  if (registered || typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // In development the worker would fight hot reloading.
  if (process.env.NODE_ENV !== "production") return;
  registered = true;

  const watch = (reg: ServiceWorkerRegistration) => {
    const check = (worker: ServiceWorker | null) => {
      if (!worker) return;
      const onState = () => {
        // A new worker finished installing while an older one controls the page: offer the update.
        if (worker.state === "installed" && navigator.serviceWorker.controller) set({ updateReady: true });
      };
      worker.addEventListener("statechange", onState);
      onState();
    };
    if (reg.waiting && navigator.serviceWorker.controller) set({ updateReady: true });
    check(reg.installing);
    reg.addEventListener("updatefound", () => check(reg.installing));
  };

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .then(async (reg) => {
      watch(reg);
      const ready = await navigator.serviceWorker.ready;
      // Keep the app's pages and the files this page already loaded, so the
      // very first visit is enough to open the app offline later.
      const loaded = performance
        .getEntriesByType("resource")
        .map((e) => e.name)
        .filter((u) => u.startsWith(location.origin + "/_next/static/"));
      ready.active?.postMessage({ type: "CACHE_APP", routes: APP_ROUTES, urls: loaded });
      // Look for a new version when the app comes back into view, and hourly.
      const update = () => reg.update().catch(() => undefined);
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && update());
      setInterval(update, 60 * 60 * 1000);
    })
    .catch(() => {
      registered = false;
    });
}

/** Switch to the waiting version now; the page reloads when it takes over. */
export async function applyUpdate() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg?.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
  else window.location.reload();
}
