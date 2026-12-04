import { NextResponse } from "next/server";
import { apiError, requireApproved } from "@/lib/server/session";
import { serverEnv } from "@/lib/server/env";
import { supabaseForRequest } from "@/lib/server/supabaseServer";
import { withinLimits } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Voice on the web uses the phone's voice-agent function as the signed-in
// person. The browser sends what was said (a recording or typed words) here;
// the person's token is added on the server, and the reply is passed back as
// it is so the app can check it exactly as the phone does.
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 25000;

export async function POST(request: Request) {
  const guard = await requireApproved(request);
  if (!guard.ok) return guard.response;

  const raw = await request.text().catch(() => "");
  if (!raw) return apiError(400, "invalid", "Nothing was sent.");
  if (raw.length > MAX_BODY_BYTES) return apiError(413, "too_long", "That recording is too long. Keep it under 30 seconds.");

  if (!(await withinLimits([{ key: `voice:user:${guard.user.id}`, limit: 40, windowSeconds: 600 }]))) {
    return NextResponse.json({ error: "Voice is busy right now.", code: "busy", retryAfter: 60 }, { status: 429 });
  }

  const supabase = await supabaseForRequest();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return apiError(401, "signed_out", "Please sign in.");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${serverEnv.supabaseUrl}/functions/v1/voice-agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: serverEnv.supabaseAnonKey },
      body: raw,
      signal: controller.signal,
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      // A 401 from the function is about voice, not this website's sign-in.
      const status = res.status === 401 ? 502 : res.status;
      return NextResponse.json(
        { error: body?.error || "The voice service had a problem.", code: body?.code || "voice_error", retryAfter: body?.retryAfter },
        { status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(body ?? {}, { headers: { "Cache-Control": "no-store" } });
  } catch {
    if (controller.signal.aborted) return apiError(504, "timeout", "That took too long.");
    return apiError(502, "unreachable", "Voice couldn't be reached.");
  } finally {
    clearTimeout(timer);
  }
}
