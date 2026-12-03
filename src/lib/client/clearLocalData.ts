/**
 * Removes everything this browser stored for the web app: the offline
 * database, the outbox, cached responses and local settings. Run on sign-out
 * and whenever the server says the account no longer has access.
 * The public landing page's cached files are left alone.
 * @param to where other open tabs of the app should go (they are told to leave).
 * @param keepOutbox keep records not yet synced (an expired sign-in or another
 *   account signing in must not lose them; they sync when that account signs in
 *   again and are never read by anyone else). Revoked access and a deliberate
 *   sign-out delete them too.
 */
export async function clearLocalData(
  to: "/login" | "/access" | "/app" = "/login",
  { keepOutbox = false }: { keepOutbox?: boolean } = {},
): Promise<void> {
  try {
    if ("indexedDB" in window && typeof indexedDB.databases === "function") {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .map((d) => d.name)
          .filter((name): name is string => Boolean(name && name.startsWith("record-am")))
          .filter((name) => !(keepOutbox && name.startsWith("record-am-outbox-")))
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
    new BroadcastChannel("record-am").postMessage({ type: "signed-out", to });
  } catch {
    /* ignore */
  }
}

// Survives clearLocalData on purpose (different prefix): it records that the
// server still has to be told about a sign-out made while offline.
const SIGNOUT_PENDING = "recordam.signout-pending";

async function serverSignOut(): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function signOutEverywhereLocal(): Promise<void> {
  const reached = await serverSignOut();
  if (!reached) {
    try {
      localStorage.setItem(SIGNOUT_PENDING, "1");
    } catch {
      /* ignore */
    }
  }
  await clearLocalData();
  window.location.replace("/login");
}

/**
 * Finishes a sign-out that was made offline. Returns "none" if there was
 * nothing to do, "done" once the server session is ended, or "failed" while
 * the server still can't be reached (the app must stay closed meanwhile).
 */
export async function finishPendingSignOut(): Promise<"none" | "done" | "failed"> {
  let pending = false;
  try {
    pending = localStorage.getItem(SIGNOUT_PENDING) === "1";
  } catch {
    return "none";
  }
  if (!pending) return "none";
  if (!(await serverSignOut())) return "failed";
  try {
    localStorage.removeItem(SIGNOUT_PENDING);
  } catch {
    /* ignore */
  }
  await clearLocalData();
  return "done";
}

/** A fresh sign-in replaces any sign-out still waiting from offline. */
export function clearPendingSignOut() {
  try {
    localStorage.removeItem(SIGNOUT_PENDING);
  } catch {
    /* ignore */
  }
}
