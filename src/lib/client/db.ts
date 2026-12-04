"use client";

import { PostgrestClient } from "@supabase/postgrest-js";

/**
 * Database client for the web app. It talks only to this website's own
 * /api/db proxy, which checks sign-in and approval on every request and adds
 * the person's token on the server. The browser never sees Supabase's
 * address or keys. Query syntax is the same as the phone app's
 * (supabase.from(...).select(...)), so its queries carry over unchanged.
 */
let client: PostgrestClient | null = null;

export const AUTH_LOST_EVENT = "ra:auth-lost";

const proxiedFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, { ...init, credentials: "same-origin", cache: "no-store" });
  if (res.status === 401 || res.status === 403) {
    // Signed out or access removed: let the app shell decide where to go.
    const body = await res.clone().json().catch(() => null) as { code?: string } | null;
    if (body?.code === "signed_out" || body?.code?.startsWith("access_")) {
      window.dispatchEvent(new CustomEvent(AUTH_LOST_EVENT, { detail: body.code }));
    }
  }
  return res;
};

export function db(): PostgrestClient {
  if (!client) {
    client = new PostgrestClient(`${window.location.origin}/api/db/rest/v1`, { fetch: proxiedFetch });
  }
  return client;
}

/** A readable message for a failed query, without database internals. */
export function dbMessage(error: { message?: string; code?: string } | null | undefined, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  // Refusals from the outbox are already worded for the person.
  if ((error as { name?: string }).name === "RecordRefused" && error.message) return error.message;
  const m = (error.message ?? "").toLowerCase();
  if (m.includes("failed to fetch") || m.includes("network")) return "You appear to be offline. Check your connection and try again.";
  if (error.code === "42501" || m.includes("row-level security") || m.includes("permission denied"))
    return "Your role in this business doesn't allow that.";
  if (m.includes("not found")) return "That record no longer exists. It may have been deleted on another device.";
  return fallback;
}
