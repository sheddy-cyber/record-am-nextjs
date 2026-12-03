import "server-only";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "./supabaseAdmin";
import { supabaseForRequest } from "./supabaseServer";

export type AccessStatus = "approved" | "pending" | "rejected" | "revoked";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  /** 'aal2' once the person has passed a two-factor check in this session. */
  aal: "aal1" | "aal2";
}

/** The signed-in user, verified with Supabase Auth, or null. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await supabaseForRequest();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const claims = data.claims as { sub: string; email?: string; aal?: string; user_metadata?: { full_name?: unknown } };
  const fullName = typeof claims.user_metadata?.full_name === "string" ? claims.user_metadata.full_name.trim() : "";
  return { id: claims.sub, email: claims.email ?? "", fullName, aal: claims.aal === "aal2" ? "aal2" : "aal1" };
}

/** Web access for an account, checked in the database on every call (never cached). */
export async function checkAccess(userId: string): Promise<AccessStatus> {
  const { data, error } = await supabaseAdmin().rpc("web_check_access", { p_user: userId });
  if (error) throw new Error(`Access check failed: ${error.message}`);
  if (data === "approved" || data === "rejected" || data === "revoked") return data;
  return "pending";
}

export async function isAdmin(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("web_is_admin", { p_user: userId });
  if (error) throw new Error(`Admin check failed: ${error.message}`);
  return data === true;
}

export function apiError(status: number, code: string, message: string) {
  return NextResponse.json({ error: message, code }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Refuses cross-site form posts (CSRF). Same-origin fetches from our own pages
 * always send a matching Origin header for POST requests.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

type Guard<T> = { ok: true; user: SessionUser } & T;
type Denied = { ok: false; response: NextResponse };

/** For every data request from the web app: signed in AND approved right now. */
export async function requireApproved(request: Request): Promise<Guard<object> | Denied> {
  if (request.method !== "GET" && request.method !== "HEAD" && !sameOrigin(request)) {
    return { ok: false, response: apiError(403, "bad_origin", "Request refused.") };
  }
  const user = await getSessionUser();
  if (!user) return { ok: false, response: apiError(401, "signed_out", "Please sign in.") };
  const status = await checkAccess(user.id);
  if (status !== "approved") {
    return {
      ok: false,
      response: apiError(403, `access_${status}`, "Your account doesn't have access to the web app."),
    };
  }
  return { ok: true, user };
}

/** For admin endpoints: an admin account that has passed two-factor sign-in. */
export async function requireAdmin(request: Request): Promise<Guard<object> | Denied> {
  if (request.method !== "GET" && request.method !== "HEAD" && !sameOrigin(request)) {
    return { ok: false, response: apiError(403, "bad_origin", "Request refused.") };
  }
  const user = await getSessionUser();
  if (!user) return { ok: false, response: apiError(401, "signed_out", "Please sign in.") };
  if (!(await isAdmin(user.id))) return { ok: false, response: apiError(404, "not_found", "Not found.") };
  if (user.aal !== "aal2") {
    return { ok: false, response: apiError(403, "mfa_required", "Confirm your authenticator code first.") };
  }
  return { ok: true, user };
}
