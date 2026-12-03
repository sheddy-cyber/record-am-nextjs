import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";
import { apiError, requireAdmin } from "@/lib/server/session";
import { generateInviteCode, hashInviteCode, inviteLink } from "@/lib/server/invites";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

type Body = Record<string, unknown>;
const str = (body: Body, key: string, max = 300) =>
  typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, ctx: RouteContext<"/api/admin/[action]">) {
  const { action } = await ctx.params;
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;
  if (action !== "overview") return apiError(404, "not_found", "Not found.");

  const db = supabaseAdmin();
  const p = { p_admin: guard.user.id };
  const [requests, accounts, invites, events] = await Promise.all([
    db.rpc("web_admin_requests", p),
    db.rpc("web_admin_accounts", p),
    db.rpc("web_admin_invites", p),
    db.rpc("web_admin_events", p),
  ]);
  const failed = [requests, accounts, invites, events].find((r) => r.error);
  if (failed?.error) return apiError(500, "server_error", failed.error.message);

  return NextResponse.json(
    {
      // ip_hash is internal; never send it to the page.
      requests: (requests.data as Array<Record<string, unknown>>).map((row) => {
        const { ip_hash, ...rest } = row;
        void ip_hash;
        return rest;
      }),
      accounts: accounts.data,
      invites: invites.data,
      events: events.data,
      me: guard.user.id,
    },
    { headers: noStore },
  );
}

export async function POST(request: Request, ctx: RouteContext<"/api/admin/[action]">) {
  const { action } = await ctx.params;
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  let body: Body = {};
  try {
    body = (await request.json()) as Body;
  } catch {
    return apiError(400, "invalid", "Invalid request.");
  }
  const db = supabaseAdmin();
  const admin = guard.user.id;

  switch (action) {
    case "access": {
      const userId = str(body, "userId", 40);
      const status = str(body, "status", 20);
      if (!UUID.test(userId) || !["approved", "rejected", "revoked", "pending"].includes(status))
        return apiError(400, "invalid", "Invalid request.");
      const { error } = await db.rpc("web_admin_set_access", {
        p_admin: admin,
        p_user: userId,
        p_status: status,
        p_note: str(body, "note", 1000) || null,
      });
      if (error) return apiError(400, "failed", error.message);
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    case "request": {
      const requestId = str(body, "requestId", 40);
      const status = str(body, "status", 20);
      if (!UUID.test(requestId) || !["new", "contacted", "approved", "rejected", "deleted"].includes(status))
        return apiError(400, "invalid", "Invalid request.");
      const { error } = await db.rpc("web_admin_set_request", {
        p_admin: admin,
        p_request: requestId,
        p_status: status,
        p_note: str(body, "note", 1000) || null,
      });
      if (error) return apiError(400, "failed", error.message);
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    case "invite": {
      const email = str(body, "email", 200).toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError(400, "invalid", "That email address isn't valid.");
      const requestId = str(body, "requestId", 40);
      const days = Math.min(60, Math.max(1, Number(body.days) || 7));
      const code = generateInviteCode();
      const { error } = await db.rpc("web_admin_create_invite", {
        p_admin: admin,
        p_code_hash: hashInviteCode(code),
        p_email: email || null,
        p_note: str(body, "note", 300) || null,
        p_days: days,
        p_request: UUID.test(requestId) ? requestId : null,
      });
      if (error) return apiError(400, "failed", error.message);
      // The code is shown once, here. Only its hash is stored.
      return NextResponse.json({ ok: true, code, link: inviteLink(new URL(request.url).origin, code) }, { headers: noStore });
    }

    case "invite-cancel": {
      const inviteId = str(body, "inviteId", 40);
      if (!UUID.test(inviteId)) return apiError(400, "invalid", "Invalid request.");
      const { error } = await db.rpc("web_admin_cancel_invite", { p_admin: admin, p_invite: inviteId });
      if (error) return apiError(400, "failed", error.message);
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    default:
      return apiError(404, "not_found", "Not found.");
  }
}
