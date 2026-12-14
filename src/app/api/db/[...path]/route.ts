import { serverEnv } from "@/lib/server/env";
import { apiError, checkAccess, getSessionUser, sameOrigin } from "@/lib/server/session";
import { supabaseForRequest } from "@/lib/server/supabaseServer";

export const dynamic = "force-dynamic";

/**
 * The web app's only way to its data. Every request is checked here (signed
 * in, approved for the web app right now, same-site for changes), and
 * forwarded to the Supabase REST API with the person's own access token, so
 * the same row-level security that protects the phone app decides what they
 * may read or change. The browser never learns the Supabase address or keys.
 *
 * Reads are sent while web access is being checked and their answer is only
 * passed on once access is confirmed; changes wait for the check first.
 */
const FORWARD_REQUEST_HEADERS = ["accept", "content-type", "prefer", "range", "range-unit", "accept-profile", "content-profile"];
const FORWARD_RESPONSE_HEADERS = ["content-type", "content-range", "preference-applied"];
// Functions the web app may call directly; everything else goes through tables.
// delete_my_account: My Profile's "Delete Account", as the phone calls it.
const ALLOWED_RPC = new Set(["web_apply_batch", "delete_my_account"]);

const noAccess = (status: string) => apiError(403, `access_${status}`, "Your account doesn't have access to the web app.");

async function forward(request: Request, path: string[]) {
  const [first, second, ...rest] = path;
  if (first !== "rest" || second !== "v1" || rest.length === 0) return apiError(404, "not_found", "Not found.");
  if (rest[0] === "rpc" && !ALLOWED_RPC.has(rest[1] ?? "")) return apiError(403, "forbidden", "Not allowed.");
  for (const h of ["accept-profile", "content-profile"]) {
    const v = request.headers.get(h);
    if (v && v !== "public") return apiError(403, "forbidden", "Not allowed.");
  }

  const isRead = request.method === "GET" || request.method === "HEAD";
  if (!isRead && !sameOrigin(request)) return apiError(403, "bad_origin", "Request refused.");
  const user = await getSessionUser();
  if (!user) return apiError(401, "signed_out", "Please sign in.");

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
  const send = async () => fetch(target, { method: request.method, headers, body: isRead ? undefined : await request.text(), cache: "no-store" });

  let upstream: Response;
  if (isRead) {
    const [status, answer] = await Promise.all([checkAccess(user.id), send()]);
    if (status !== "approved") {
      void answer.body?.cancel();
      return noAccess(status);
    }
    upstream = answer;
  } else {
    const status = await checkAccess(user.id);
    if (status !== "approved") return noAccess(status);
    upstream = await send();
  }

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
