import "server-only";
import { createHmac } from "node:crypto";
import { serverEnv } from "./env";

/** The caller's IP as reported by Vercel's edge (first x-forwarded-for entry). */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim() || null;
  return headers.get("x-real-ip");
}

/** Keyed hash of the IP so rate limits work without storing the address itself. */
export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  return createHmac("sha256", serverEnv.ipHashSecret).update(ip).digest("hex").slice(0, 32);
}
