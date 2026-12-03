import "server-only";
import { supabaseAdmin } from "./supabaseAdmin";
import { clientIp, hashIp } from "./clientIp";

/**
 * Counts one attempt for each key and reports whether all are still within
 * the limit. Fails open if the database can't be reached, because Supabase
 * Auth applies its own limits too.
 */
export async function withinLimits(
  checks: Array<{ key: string; limit: number; windowSeconds: number }>,
): Promise<boolean> {
  const results = await Promise.all(
    checks.map(({ key, limit, windowSeconds }) =>
      supabaseAdmin().rpc("web_rate_hit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds }),
    ),
  );
  return results.every((r) => r.error || r.data === true);
}

export const visitorKey = (request: Request) => hashIp(clientIp(request.headers)) ?? "unknown";
