"use client";

// Talking to the voice service (the phone's lib/voice/client.ts). What the
// shop knows (products, customers, who owes) goes with each request so the
// reading can name them; the reply is checked here by interpret().

import { localDateString } from "@/lib/data/queries";
import type { Customer, CustomerDebt, Product } from "@/lib/shared/types";
import type { InterpretContext } from "./interpret";
import type { ModelResult, VoiceTurn } from "./model";
import type { VoiceCustomer, VoiceOpenDebt, VoiceProduct } from "./types";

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

export interface AgentReply {
  transcript: string;
  result: ModelResult | null;
}

export interface VoiceData {
  products: Product[];
  customers: Customer[];
  debts: CustomerDebt[];
  branchId: string;
}

export type Catalogue = Pick<InterpretContext, "products" | "customers" | "openDebts">;

export function voiceCatalogue(data: VoiceData): Catalogue {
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
  const customers: VoiceCustomer[] = data.customers
    .filter((c) => c.is_active !== false)
    .map((c) => ({ id: c.id, name: c.name, phone: c.phone ?? undefined }));
  const openDebts: VoiceOpenDebt[] = data.debts
    .filter((d) => d.status !== "settled" && Number(d.balance) > 0)
    .map((d) => ({ id: d.id, customerId: d.customer_id, customerName: d.customer_name, balance: Number(d.balance), createdAt: d.created_at }));
  return { products, customers, openDebts };
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const today = () => ({ day: localDateString(), weekday: WEEKDAYS[new Date().getDay()] });

function payloadCatalogue(data: VoiceData) {
  const { products, customers, openDebts } = voiceCatalogue(data);
  const owes = new Map<string, number>();
  for (const d of openDebts) {
    const k = d.customerId ?? d.customerName.toLowerCase();
    owes.set(k, (owes.get(k) ?? 0) + d.balance);
  }
  // Most recently changed first: the server keeps the first 150 (after any
  // that match what was said), so a large shop's active items make the cut.
  const recent = data.products.filter((p) => p.is_active !== false).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const order = new Map(recent.map((p, i) => [p.id, i]));
  const byRecent = [...products].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  return {
    products: byRecent.map((p) => ({ id: p.id, name: p.name, unit: p.unit, price: p.sellingPrice })),
    customers: customers.map((c) => ({ id: c.id, name: c.name, owes: owes.get(c.id) ?? owes.get(c.name.toLowerCase()) ?? 0 })),
    hints: recent.slice(0, 20).map((p) => p.name),
  };
}

export async function askVoiceAgent(params: {
  audio?: { base64: string; mimeType: string };
  text?: string;
  history: VoiceTurn[];
  data: VoiceData;
  signal?: AbortSignal;
}): Promise<AgentReply> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new VoiceError("offline", "You're offline.");
  const { day, weekday } = today();
  const body: Record<string, unknown> = { today: day, weekday, history: params.history, ...payloadCatalogue(params.data) };
  if (params.text) body.text = params.text;
  else if (params.audio) {
    body.audio = params.audio.base64;
    body.mimeType = params.audio.mimeType;
  }
  let res: Response;
  try {
    res = await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal: params.signal,
    });
  } catch (err) {
    if (params.signal?.aborted) throw err;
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
  if (data?.noSpeech) throw new VoiceError("no_speech", "I didn't catch any words.");
  return { transcript: String(data?.transcript ?? ""), result: data?.result ?? null };
}
