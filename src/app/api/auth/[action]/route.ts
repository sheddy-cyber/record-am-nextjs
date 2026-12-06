import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { friendlyAuthError, isValidEmail, normaliseEmail, passwordProblem } from "@/lib/authRules";
import { supabaseForRequest } from "@/lib/server/supabaseServer";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";
import { apiError, checkAccess, getSessionUser, isAdmin, sameOrigin } from "@/lib/server/session";
import { withinLimits, visitorKey } from "@/lib/server/rateLimit";
import { hashInviteCode, normaliseInviteCode } from "@/lib/server/invites";
import { serverEnv } from "@/lib/server/env";

type Body = Record<string, unknown>;
const str = (body: Body, key: string, max = 200) =>
  typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";

const ok = (data: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
const tooMany = () => apiError(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");

/** Where a signed-in person should go next. */
async function destinationFor(userId: string) {
  const status = await checkAccess(userId);
  return status === "approved" ? "/app" : "/access";
}

const INVITE_RESULTS: Record<string, string> = {
  invalid: "That invite code isn't valid.",
  expired: "That invite has expired. Ask for a new one.",
  used: "That invite has already been used.",
  cancelled: "That invite was cancelled. Ask for a new one.",
  email_mismatch: "That invite was made for a different email address.",
  blocked: "This account can't use invites. Contact Record Am.",
};

async function redeemInvite(userId: string, code: string) {
  const { data, error } = await supabaseAdmin().rpc("web_redeem_invite", {
    p_user: userId,
    p_code_hash: hashInviteCode(code),
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function POST(request: Request, ctx: RouteContext<"/api/auth/[action]">) {
  const { action } = await ctx.params;
  if (!sameOrigin(request)) return apiError(403, "bad_origin", "Request refused.");

  let body: Body = {};
  try {
    body = (await request.json()) as Body;
  } catch {
    /* some actions have no body */
  }

  const supabase = await supabaseForRequest();
  const visitor = visitorKey(request);

  try {
    switch (action) {
      case "login": {
        const email = normaliseEmail(str(body, "email"));
        const password = typeof body.password === "string" ? body.password : "";
        if (!isValidEmail(email) || !password) return apiError(400, "invalid", "Enter your email and password.");
        if (
          !(await withinLimits([
            { key: `login:ip:${visitor}`, limit: 20, windowSeconds: 900 },
            { key: `login:email:${email}`, limit: 8, windowSeconds: 900 },
          ]))
        )
          return tooMany();
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error || !data.user) {
          const unconfirmed = error?.message.toLowerCase().includes("not confirmed");
          return apiError(unconfirmed ? 403 : 401, unconfirmed ? "unconfirmed" : "bad_credentials", friendlyAuthError(error));
        }
        // Who signed in, for an approved account, so the app opens without asking again.
        const [status, admin] = await Promise.all([checkAccess(data.user.id), isAdmin(data.user.id)]);
        if (status !== "approved") return ok({ next: "/access" });
        const meta = data.user.user_metadata as { full_name?: unknown } | undefined;
        return ok({
          next: "/app",
          me: {
            userId: data.user.id,
            email: data.user.email ?? email,
            fullName: typeof meta?.full_name === "string" ? meta.full_name.trim() : "",
            isAdmin: admin,
          },
        });
      }

      case "signup": {
        const fullName = str(body, "fullName", 100);
        const phone = str(body, "phone", 30);
        const email = normaliseEmail(str(body, "email"));
        const password = typeof body.password === "string" ? body.password : "";
        const invite = normaliseInviteCode(str(body, "invite", 40));
        if (!fullName) return apiError(400, "invalid", "Enter your full name.");
        if (!isValidEmail(email)) return apiError(400, "invalid", "Enter a valid email address.");
        const problem = passwordProblem(password);
        if (problem) return apiError(400, "weak_password", problem);
        if (!(await withinLimits([{ key: `signup:ip:${visitor}`, limit: 5, windowSeconds: 3600 }]))) return tooMany();

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName, phone } },
        });
        if (error) return apiError(400, "signup_failed", friendlyAuthError(error));

        // Supabase hides whether an email is already registered: an existing
        // address comes back with no identities and no email is sent.
        const isNew = Boolean(data.user && (data.user.identities?.length ?? 0) > 0);
        let inviteResult: string | undefined;
        if (isNew && invite && data.user) {
          if (!(await withinLimits([{ key: `invite:ip:${visitor}`, limit: 10, windowSeconds: 3600 }]))) return tooMany();
          inviteResult = await redeemInvite(data.user.id, invite);
        }
        return ok({
          next: `/verify?email=${encodeURIComponent(email)}`,
          inviteMessage: inviteResult && inviteResult !== "approved" ? INVITE_RESULTS[inviteResult] : undefined,
        });
      }

      case "verify": {
        const email = normaliseEmail(str(body, "email"));
        const code = str(body, "code", 10).replace(/\D/g, "");
        const type = body.type === "recovery" ? "recovery" : "signup";
        if (!isValidEmail(email) || code.length < 6) return apiError(400, "invalid", "Enter the 6-digit code from the email.");
        if (!(await withinLimits([{ key: `verify:email:${email}`, limit: 10, windowSeconds: 900 }]))) return tooMany();
        const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type });
        if (error || !data.user) return apiError(400, "bad_code", friendlyAuthError(error));
        return ok({ next: type === "recovery" ? "/reset" : await destinationFor(data.user.id) });
      }

      case "resend": {
        const email = normaliseEmail(str(body, "email"));
        if (!isValidEmail(email)) return apiError(400, "invalid", "Enter a valid email address.");
        if (
          !(await withinLimits([
            { key: `email:ip:${visitor}`, limit: 5, windowSeconds: 3600 },
            { key: `email:addr:${email}`, limit: 3, windowSeconds: 3600 },
          ]))
        )
          return tooMany();
        const { error } = await supabase.auth.resend({ type: "signup", email });
        if (error) return apiError(400, "resend_failed", friendlyAuthError(error));
        return ok();
      }

      case "forgot": {
        const email = normaliseEmail(str(body, "email"));
        if (!isValidEmail(email)) return apiError(400, "invalid", "Enter a valid email address.");
        if (
          !(await withinLimits([
            { key: `email:ip:${visitor}`, limit: 5, windowSeconds: 3600 },
            { key: `email:addr:${email}`, limit: 3, windowSeconds: 3600 },
          ]))
        )
          return tooMany();
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        // Don't reveal whether the address has an account, except for sending limits.
        if (error && friendlyAuthError(error).startsWith("Too many")) return tooMany();
        return ok({ next: `/verify?type=recovery&email=${encodeURIComponent(email)}` });
      }

      case "reset": {
        const user = await getSessionUser();
        if (!user) return apiError(401, "signed_out", "Your reset code has expired. Start again.");
        const password = typeof body.password === "string" ? body.password : "";
        const problem = passwordProblem(password);
        if (problem) return apiError(400, "weak_password", problem);
        const { error } = await supabase.auth.updateUser({ password });
        if (error) return apiError(400, "reset_failed", friendlyAuthError(error));
        return ok({ next: await destinationFor(user.id) });
      }

      case "join": {
        // "Join your team" with the Business ID the owner shared (the phone's
        // join-business screen). Works before web access is approved: staff
        // of an approved business get access through it.
        const user = await getSessionUser();
        if (!user) return apiError(401, "signed_out", "Please sign in.");
        if (!(await withinLimits([{ key: `join:user:${user.id}`, limit: 10, windowSeconds: 3600 }]))) return tooMany();
        const businessId = str(body, "businessId", 80).replace(/\s+/g, "");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId))
          return apiError(400, "invalid", "That doesn't look like a Business ID. Ask the owner to copy it from Team in the app.");
        const mine = await supabase
          .from("business_members")
          .select("business_id, businesses(name)")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();
        if (mine.data && mine.data.business_id !== businessId) {
          const name = (mine.data.businesses as { name?: string } | null)?.name ?? "another business";
          return apiError(409, "already_member", `This account already belongs to ${name}. Use a different account to join another business.`);
        }
        const { data, error } = await supabase.rpc("join_business_by_id", { p_business_id: businessId });
        const result = (data ?? {}) as { success?: boolean; error?: string; business?: { name?: string }; staff_id?: string; role?: string };
        if (error || !result.success) return apiError(400, "join_failed", result.error ?? "Check the Business ID and try again.");
        const access = await checkAccess(user.id);
        return ok({
          businessName: result.business?.name ?? "the business",
          staffId: result.staff_id ?? null,
          role: result.role ?? "cashier",
          next: access === "approved" ? "/app" : null,
        });
      }

      case "password": {
        // "Update password" on My Profile. The current password is checked
        // first, so a browser left signed in can't be used to take the account.
        const user = await getSessionUser();
        if (!user?.email) return apiError(401, "signed_out", "Please sign in.");
        if (!(await withinLimits([{ key: `password:user:${user.id}`, limit: 5, windowSeconds: 900 }]))) return tooMany();
        const current = typeof body.current === "string" ? body.current : "";
        const password = typeof body.password === "string" ? body.password : "";
        if (!current) return apiError(400, "invalid", "Enter your current password.");
        const problem = passwordProblem(password);
        if (problem) return apiError(400, "weak_password", problem);
        if (password === current) return apiError(400, "same_password", "Choose a password different from your current one.");
        const check = createClient(serverEnv.supabaseUrl, serverEnv.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const signIn = await check.auth.signInWithPassword({ email: user.email, password: current });
        if (signIn.error) return apiError(400, "wrong_password", "Your current password isn't right.");
        await check.auth.signOut({ scope: "local" }).catch(() => undefined);
        const { error } = await supabase.auth.updateUser({ password });
        if (error) return apiError(400, "update_failed", friendlyAuthError(error));
        return ok();
      }

      case "logout": {
        // Only this browser's session: the phone app stays signed in.
        await supabase.auth.signOut({ scope: "local" });
        return ok({ next: "/login" });
      }

      case "invite": {
        const user = await getSessionUser();
        if (!user) return apiError(401, "signed_out", "Please sign in.");
        const code = normaliseInviteCode(str(body, "code", 40));
        if (code.length < 8) return apiError(400, "invalid", "Enter the invite code you were sent.");
        if (!(await withinLimits([{ key: `invite:user:${user.id}`, limit: 10, windowSeconds: 3600 }]))) return tooMany();
        const result = await redeemInvite(user.id, code);
        if (result !== "approved") return apiError(400, `invite_${result}`, INVITE_RESULTS[result] ?? "That invite can't be used.");
        return ok({ next: "/app" });
      }

      case "mfa-enroll": {
        const user = await getSessionUser();
        if (!user || !(await isAdmin(user.id))) return apiError(404, "not_found", "Not found.");
        const { data: factors } = await supabase.auth.mfa.listFactors();
        if (factors?.totp?.some((f) => f.status === "verified"))
          return apiError(409, "already_enrolled", "Two-factor sign-in is already set up.");
        // Clear half-finished set-ups so a new QR code can be issued.
        for (const f of factors?.all ?? []) {
          if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
        const { data, error } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `Record Am admin ${new Date().toISOString().slice(0, 10)}`,
          issuer: "Record Am",
        });
        if (error || !data) return apiError(400, "enroll_failed", friendlyAuthError(error, "Couldn't start two-factor set-up."));
        return ok({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
      }

      case "mfa-verify": {
        const user = await getSessionUser();
        if (!user || !(await isAdmin(user.id))) return apiError(404, "not_found", "Not found.");
        const code = str(body, "code", 10).replace(/\D/g, "");
        if (code.length !== 6) return apiError(400, "invalid", "Enter the 6-digit code from your authenticator app.");
        if (!(await withinLimits([{ key: `mfa:user:${user.id}`, limit: 6, windowSeconds: 300 }]))) return tooMany();
        let factorId = str(body, "factorId", 64);
        if (!factorId) {
          const { data: factors } = await supabase.auth.mfa.listFactors();
          factorId = factors?.totp?.find((f) => f.status === "verified")?.id ?? "";
        }
        if (!factorId) return apiError(400, "no_factor", "Set up two-factor sign-in first.");
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
        if (error) {
          const limited = friendlyAuthError(error).startsWith("Too many");
          return limited
            ? tooMany()
            : apiError(400, "bad_code", "That code is wrong. Enter the newest 6-digit code from your authenticator app.");
        }
        return ok({ next: "/admin" });
      }

      default:
        return apiError(404, "not_found", "Not found.");
    }
  } catch (err) {
    console.error(`[auth/${action}]`, err instanceof Error ? err.message : err);
    return apiError(500, "server_error", "Something went wrong on our side. Please try again.");
  }
}

export async function GET(_request: Request, ctx: RouteContext<"/api/auth/[action]">) {
  const { action } = await ctx.params;
  if (action !== "mfa-status") return apiError(404, "not_found", "Not found.");
  const user = await getSessionUser();
  if (!user || !(await isAdmin(user.id))) return apiError(404, "not_found", "Not found.");
  const supabase = await supabaseForRequest();
  const { data } = await supabase.auth.mfa.listFactors();
  return ok({ enrolled: Boolean(data?.totp?.some((f) => f.status === "verified")), aal: user.aal });
}
