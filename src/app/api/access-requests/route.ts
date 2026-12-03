import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";
import { clientIp, hashIp } from "@/lib/server/clientIp";

// Requests faster than this after the form appeared are treated as bots.
const MIN_FILL_MS = 2500;
const WANTS = new Set(["android", "web", "both"]);

type Body = Record<string, unknown>;

const text = (body: Body, key: string, max: number) => {
  const value = body[key];
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
};

const looksLikeContact = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || /^\+?[\d\s()-]{7,20}$/.test(value);

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Honeypot or instant submission: answer as if it worked so bots learn nothing.
  const elapsed = typeof body.elapsedMs === "number" ? body.elapsedMs : 0;
  if (text(body, "website", 200) !== "" || elapsed < MIN_FILL_MS) {
    return NextResponse.json({ ok: true });
  }

  const name = text(body, "name", 100);
  const businessName = text(body, "businessName", 120);
  const businessType = text(body, "businessType", 80);
  const contact = text(body, "contact", 120);
  const reason = text(body, "reason", 500);
  const wants = text(body, "wants", 10);

  if (!name || !businessName || !contact || !reason) {
    return NextResponse.json({ error: "Please fill in every field marked *." }, { status: 400 });
  }
  if (!looksLikeContact(contact)) {
    return NextResponse.json({ error: "Enter a valid phone number or email address so I can reply." }, { status: 400 });
  }
  if (!WANTS.has(wants)) {
    return NextResponse.json({ error: "Choose the Android app, the web app or both." }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin().rpc("submit_web_access_request", {
    p_name: name,
    p_business_name: businessName,
    p_business_type: businessType || null,
    p_contact: contact,
    p_wants: wants,
    p_reason: reason,
    p_ip_hash: hashIp(clientIp(request.headers)),
  });

  if (error) {
    console.error("[access-requests] store failed:", error.message);
    return NextResponse.json(
      { error: "Your request couldn't be saved right now. Please use the WhatsApp or email button instead." },
      { status: 500 },
    );
  }
  if (data === "rate_limited") {
    return NextResponse.json(
      { error: "Too many requests from your connection. Please try again in an hour, or use WhatsApp or email." },
      { status: 429 },
    );
  }
  // 'stored' or 'duplicate': both look the same to the sender.
  return NextResponse.json({ ok: true });
}
