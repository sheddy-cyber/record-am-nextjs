/**
 * Removes everything this browser stored for the web app: the offline
 * database, the outbox, cached responses and local settings. Run on sign-out
 * and whenever the server says the account no longer has access.
 * The public landing page's cached files are left alone.
 */
export async function clearLocalData(): Promise<void> {
  try {
    if ("indexedDB" in window && typeof indexedDB.databases === "function") {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .map((d) => d.name)
          .filter((name): name is string => Boolean(name && name.startsWith("record-am")))
          .map(
            (name) =>
              new Promise<void>((resolve) => {
                const req = indexedDB.deleteDatabase(name);
                req.onsuccess = req.onerror = req.onblocked = () => resolve();
              }),
          ),
      );
    }
  } catch {
    /* continue clearing the rest */
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("ra-app")).map((k) => caches.delete(k)));
    }
  } catch {
    /* ignore */
  }
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("record-am")) localStorage.removeItem(key);
    for (const key of Object.keys(sessionStorage)) if (key.startsWith("record-am")) sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  // Tell the service worker (and other tabs) to drop anything user-specific.
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_USER_DATA" });
    new BroadcastChannel("record-am").postMessage({ type: "signed-out" });
  } catch {
    /* ignore */
  }
}

export async function signOutEverywhereLocal(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
  await clearLocalData();
  window.location.replace("/login");
}
