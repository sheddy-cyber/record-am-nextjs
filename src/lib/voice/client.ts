"use client";

// What the shop knows, and talking to the voice service (the phone's
// lib/voice/client.ts). Commands are understood in the browser by the voice
// engine (./engine), so typed commands need no service call. /api/voice
// passes the signed-in person's request to the voice-agent function for
//   - speech-to-text of a recording (mode 'transcribe'), and
//   - a second opinion from the language model (schema 2), only when the
//     engine could not make sense of a sentence.

import { localDateString } from "@/lib/data/queries";
import type { Customer, CustomerDebt, PaymentAccount, Product, Supplier } from "@/lib/shared/types";
import { validateReading, type Reading } from "./engine/command";
import type { EngineContext } from "./engine/dialogue";
import type { VoiceAccount, VoiceOpenDebt, VoicePerson, VoiceProduct } from "./types";

export type VoiceErrorKind = "offline" | "busy" | "timeout" | "no_speech" | "service" | "signed_out" | "too_long";

export class VoiceError extends Error {
  kind: VoiceErrorKind;
  retryAfter?: number;
  constructor(kind: VoiceErrorKind, message: string, retryAfter?: number) {
    super(message);
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

export interface VoiceData {
  businessId: string;
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  debts: CustomerDebt[];
  /** Bank accounts and POS terminals (Business Settings → Payment accounts). */
  accounts: PaymentAccount[];
  branchId: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const today = () => ({ day: localDateString(), weekday: WEEKDAYS[new Date().getDay()] });

// ─── What the shop knows ────────────────────────────────────────────────────

/** The shop's products, customers, suppliers, open debts and payment accounts, as the engine reads them. */
export function engineContext(data: VoiceData): EngineContext {
  const products: VoiceProduct[] = data.products
    .filter((p) => p.is_active !== false)
    .map((p) => ({
      id: p.id,
      name: p.name,
      unit: p.unit || "piece",
      sellingPrice: Number(p.selling_price) || 0,
      costPrice: Number(p.cost_price) || 0,
      isService: Boolean(p.is_service),
      stock: p.is_service ? null : Number(p.inventory?.find((i) => i.branch_id === data.branchId)?.quantity ?? 0),
    }));
  const customers: VoicePerson[] = data.customers.filter((c) => c.is_active !== false).map((c) => ({ id: c.id, name: c.name }));
  const suppliers: VoicePerson[] = data.suppliers.filter((s) => s.is_active !== false && !s.merged_into_id).map((s) => ({ id: s.id, name: s.name }));
  const openDebts: VoiceOpenDebt[] = data.debts
    .filter((d) => d.status !== "settled" && Number(d.balance) > 0)
    .map((d) => ({ id: d.id, customerId: d.customer_id, customerName: d.customer_name, balance: Number(d.balance), createdAt: d.created_at }));
  const accounts: VoiceAccount[] = data.accounts.filter((a) => a.is_active !== false).map((a) => ({ id: a.id, name: a.name, channel: a.channel }));
  const known = new Set(products.map((p) => p.id));
  const aliases = Object.fromEntries(Object.entries(loadAliases(data.businessId)).filter(([, id]) => known.has(id)));
  return { today: today().day, products, customers, suppliers, openDebts, aliases, accounts };
}

// ─── Names learned from the person's choices ────────────────────────────────
// "charger" → HP Charger after it was picked once, so it is not asked again.
// Kept on this device, per business, as the phone keeps them.

const aliasKey = (businessId: string) => `record-am:voice-aliases:${businessId}`;

function loadAliases(businessId: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(aliasKey(businessId)) || "{}");
  } catch {
    return {};
  }
}

export function rememberAliases(businessId: string, learned: Record<string, string>) {
  if (!Object.keys(learned).length) return;
  // The newest 200 names are kept.
  const merged = Object.entries({ ...loadAliases(businessId), ...learned }).slice(-200);
  try {
    localStorage.setItem(aliasKey(businessId), JSON.stringify(Object.fromEntries(merged)));
  } catch {
    /* private mode */
  }
}

/** Up to 25 names: at most 4 accounts, then products, with 10 places kept for customers when there are that many. */
function speechHints(accounts: string[], products: string[], customers: string[]) {
  const a = accounts.slice(0, 4);
  const c = customers.slice(0, 10);
  const p = products.slice(0, 25 - a.length - c.length);
  return [...a, ...p, ...customers.slice(0, 25 - a.length - p.length)];
}

function serverCatalogue(data: VoiceData, ctx: EngineContext) {
  const owes = new Map<string, number>();
  for (const d of ctx.openDebts) {
    const k = d.customerId ?? d.customerName.toLowerCase();
    owes.set(k, (owes.get(k) ?? 0) + d.balance);
  }
  // Most recently changed first: the server keeps the first 150 (after any that
  // match what was said), so a large shop's active items make the cut.
  const recent = data.products.filter((p) => p.is_active !== false).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const order = new Map(recent.map((p, i) => [p.id, i]));
  const byRecent = [...ctx.products].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  return {
    products: byRecent.map((p) => ({ id: p.id, name: p.name, unit: p.unit, price: p.sellingPrice })),
    customers: ctx.customers.map((c) => ({ id: c.id, name: c.name, owes: owes.get(c.id) ?? owes.get(c.name.toLowerCase()) ?? 0 })),
    suppliers: ctx.suppliers,
    // Names to prime speech-to-text with (the server keeps 25): payment accounts ("Moniepoint"),
    // recently changed products, then customers.
    hints: speechHints(
      (ctx.accounts ?? []).map((a) => a.name),
      recent.map((p) => p.name),
      ctx.customers.map((c) => c.name),
    ),
  };
}

// ─── Requests ───────────────────────────────────────────────────────────────

async function call(body: Record<string, unknown>, signal?: AbortSignal) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new VoiceError("offline", "You're offline.");
  const { day, weekday } = today();
  let res: Response;
  try {
    res = await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ today: day, weekday, ...body }),
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw navigator.onLine === false ? new VoiceError("offline", "You're offline.") : new VoiceError("service", "Voice couldn't be reached.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 429) throw new VoiceError("busy", "Voice is busy right now.", Number(data?.retryAfter) || 30);
    if (res.status === 401 || res.status === 403) throw new VoiceError("signed_out", "Sign in again to use voice.");
    if (res.status === 413) throw new VoiceError("too_long", "That recording is too long. Keep it under 30 seconds.");
    if (res.status === 504) throw new VoiceError("timeout", "That took too long.");
    throw new VoiceError("service", data?.error || "The voice service had a problem.");
  }
  return data;
}

/** Speech-to-text of a recording. */
export async function transcribe(params: { audio: { base64: string; mimeType: string }; data: VoiceData; signal?: AbortSignal }): Promise<string> {
  const { hints } = serverCatalogue(params.data, engineContext(params.data));
  const out = await call({ mode: "transcribe", audio: params.audio.base64, mimeType: params.audio.mimeType, hints }, params.signal);
  const transcript = String(out?.transcript ?? "").trim();
  if (out?.noSpeech || !transcript) throw new VoiceError("no_speech", "I didn't catch any words.");
  return transcript;
}

/**
 * The language model's reading of a sentence, checked against the command
 * schema. Null when the service has no reading to give (a reply that does
 * not fit, or "not a shop record").
 */
export async function readWithModel(params: { text: string; data: VoiceData; signal?: AbortSignal }): Promise<Reading | null> {
  const { products, customers, suppliers } = serverCatalogue(params.data, engineContext(params.data));
  const out = await call({ schema: 2, text: params.text, products, customers, suppliers }, params.signal);
  if (!out?.reading) return null;
  const checked = validateReading(out.reading);
  if (!checked.ok || !checked.understood || !checked.commands.length) return null;
  return { commands: checked.commands, unknown: [], source: "model" };
}
