"use client";

// The market list: what customers asked for that isn't stocked, ported from
// the phone app's lib/customerRequests.ts. Saves go through the device
// outbox like every other record, so the list works offline.
import { db } from "@/lib/client/db";
import type { CustomerRequest, CustomerRequestStatus } from "@/lib/shared/types";
import type { OutboxItem } from "./outbox";
import { newId, type Batch } from "./save";

/** This branch's requests and the business-wide ones, newest first. */
export async function fetchRequests(businessId: string, branchId: string): Promise<CustomerRequest[]> {
  const { data, error } = await db()
    .from("customer_requests")
    .select("*")
    .eq("business_id", businessId)
    .or(`branch_id.eq.${branchId},branch_id.is.null`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as CustomerRequest[];
}

const batch = (kind: string, steps: Batch["steps"], summary: string): Batch => ({ id: newId(), kind, steps, summary, createdAt: new Date().toISOString() });

export function buildRequestSave(input: {
  businessId: string;
  branchId: string;
  userId: string;
  userName: string;
  itemName: string;
  quantityNeeded: string;
  customerName: string;
  customerPhone: string;
  notes: string;
}): Batch & { request: CustomerRequest } {
  const now = new Date().toISOString();
  const request: CustomerRequest = {
    id: newId(),
    business_id: input.businessId,
    branch_id: input.branchId,
    item_name: input.itemName.trim(),
    customer_name: input.customerName.trim() || undefined,
    customer_phone: input.customerPhone.trim() || undefined,
    quantity_needed: input.quantityNeeded.trim() || undefined,
    notes: input.notes.trim() || undefined,
    status: "pending",
    recorded_by: input.userId,
    recorded_by_name: input.userName || undefined,
    created_at: now,
    updated_at: now,
  };
  const b = batch("request_save", [{ op: "insert", table: "customer_requests", row: { ...request } }], `"${request.item_name}" added to your market list`);
  b.meta = { request: { row: request } };
  return { ...b, request };
}

/** Bought, or back to needed (the phone's tick). */
export function buildRequestStatus(request: CustomerRequest, status: CustomerRequestStatus): Batch {
  const now = new Date().toISOString();
  const row: CustomerRequest = { ...request, status, bought_at: status === "bought" ? now : request.bought_at, updated_at: now };
  const b = batch("request_status", [{ op: "request_status", id: request.id, status }], status === "bought" ? "Marked as bought" : "Moved back to needed");
  b.meta = { request: { row } };
  return b;
}

export function buildRequestDelete(request: CustomerRequest): Batch {
  const b = batch("request_delete", [{ op: "request_delete", id: request.id }], "Item removed from list");
  b.meta = { request: { row: request, removed: true } };
  return b;
}

/** The list with unsynced additions, ticks and removals applied (newest change wins). */
export function overlayRequests(list: CustomerRequest[], items: OutboxItem[]): (CustomerRequest & { pending?: boolean })[] {
  const byId = new Map<string, CustomerRequest & { pending?: boolean }>(list.map((r) => [r.id, r]));
  for (const i of items) {
    const r = i.meta?.request;
    if (!r) continue;
    if (r.removed) byId.delete(r.row.id);
    else byId.set(r.row.id, { ...r.row, pending: true });
  }
  return [...byId.values()].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/** WhatsApp message telling the customer it's in, as the phone writes it. */
export function whatsAppUrl(phone: string, customerName: string | undefined, itemName: string, businessName: string): string {
  let clean = phone.replace(/[^0-9+]/g, "");
  if (clean.startsWith("+")) clean = clean.slice(1);
  else if (clean.startsWith("0")) clean = `234${clean.slice(1)}`;
  const greeting = customerName?.trim() ? `Hello ${customerName.trim()}` : "Hello";
  const text = `${greeting}, the "${itemName.trim()}" you requested is now available at ${businessName}. You can stop by anytime to pick it up!`;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export const telUrl = (phone: string) => `tel:${phone.replace(/[^0-9+]/g, "")}`;
