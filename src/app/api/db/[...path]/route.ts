import { serverEnv } from "@/lib/server/env";
import { apiError, requireApproved } from "@/lib/server/session";
import { supabaseForRequest } from "@/lib/server/supabaseServer";

export const dynamic = "force-dynamic";

/**
 * The web app's only way to its data. Every request is checked here (signed
 * in, approved for the web app right now, same-site), then forwarded to the
 * Supabase REST API with the person's own access token, so the same
 * row-level security that protects the phone app decides what they may read
 * or change. The browser never learns the Supabase address or keys.
 */
const FORWARD_REQUEST_HEADERS = ["accept", "content-type", "prefer", "range", "range-unit", "accept-profile", "content-profile"];
const FORWARD_RESPONSE_HEADERS = ["content-type", "content-range", "preference-applied"];
// Functions the web app may call directly; everything else goes through tables.
const ALLOWED_RPC = new Set(["web_apply_batch"]);

async function forward(request: Request, path: string[]) {
  const [first, second, ...rest] = path;
  if (first !== "rest" || second !== "v1" || rest.length === 0) return apiError(404, "not_found", "Not found.");
  if (rest[0] === "rpc" && !ALLOWED_RPC.has(rest[1] ?? "")) return apiError(403, "forbidden", "Not allowed.");
  for (const h of ["accept-profile", "content-profile"]) {
    const v = request.headers.get(h);
    if (v && v !== "public") return apiError(403, "forbidden", "Not allowed.");
  }

  const guard = await requireApproved(request);
  if (!guard.ok) return guard.response;

  const supabase = await supabaseForRequest();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return apiError(401, "signed_out", "Please sign in.");

  const url = new URL(request.url);
  const target = `${serverEnv.supabaseUrl}/rest/v1/${rest.map(encodeURIComponent).join("/")}${url.search}`;
  const headers = new Headers({ apikey: serverEnv.supabaseAnonKey, Authorization: `Bearer ${token}` });
  for (const h of FORWARD_REQUEST_HEADERS) {
    const v = request.headers.get(h);
    if (v) headers.set(h, v);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: hasBody ? await request.text() : undefined,
    cache: "no-store",
  });

  const out = new Headers({ "Cache-Control": "no-store" });
  for (const h of FORWARD_RESPONSE_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers: out });
}

type Ctx = { params: Promise<{ path: string[] }> };
const handler = async (request: Request, ctx: Ctx) => forward(request, (await ctx.params).path);

export const GET = handler;
export const HEAD = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
