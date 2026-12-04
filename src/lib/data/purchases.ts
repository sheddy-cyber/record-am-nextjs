"use client";

// Goods bought (purchases), loaded as the phone's purchase list and
// record-purchase screen do (store/purchaseStore.ts fetchPurchasePage and
// hydratePurchase). Only owners, managers and auditors can read them.
import { db } from "@/lib/client/db";
import type { Purchase } from "@/lib/shared/types";

export interface PurchaseLine {
  id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  product_name: string;
  unit: string;
}

/** A purchase with its supplier's name and its lines, ready for lists and the form. */
export interface PurchaseRecord extends Omit<Purchase, "items" | "supplier"> {
  supplier_name: string | null;
  items: PurchaseLine[];
  pending?: boolean;
}

export type PurchaseRow = Omit<Purchase, "items" | "supplier"> & {
  supplier?: { name?: string } | null;
  items?: { id: string; product_id: string; quantity: number; unit_cost: number; total_cost: number; product?: { name?: string; unit?: string } | null }[];
};

export const PURCHASE_SELECT = "*, supplier:suppliers(name), items:purchase_items(id, product_id, quantity, unit_cost, total_cost, product:products(name, unit))";

export function toPurchaseRecord(row: PurchaseRow): PurchaseRecord {
  const { supplier, items, ...rest } = row;
  return {
    ...rest,
    supplier_name: supplier?.name ?? null,
    items: (items ?? []).map((i) => ({
      id: i.id,
      product_id: i.product_id,
      quantity: Number(i.quantity) || 0,
      unit_cost: Number(i.unit_cost) || 0,
      total_cost: Number(i.total_cost) || 0,
      product_name: i.product?.name ?? "Item",
      unit: i.product?.unit ?? "piece",
    })),
  };
}

/** "2x Rice, 5x Oil", as the phone's purchase rows. */
export const itemsSummary = (p: Pick<PurchaseRecord, "items">) =>
  p.items.map((i) => `${Number(i.quantity)}x ${i.product_name}`).join(", ") || "Goods";

/** The branch's goods bought, newest first, by the date on each record. */
export async function fetchPurchases(businessId: string, branchId: string, from?: string, to?: string): Promise<PurchaseRecord[]> {
  let q = db().from("purchases").select(PURCHASE_SELECT).eq("business_id", businessId).eq("branch_id", branchId);
  if (from) q = q.gte("purchase_date", from);
  if (to) q = q.lte("purchase_date", to);
  const { data, error } = await q.order("purchase_date", { ascending: false }).order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  return ((data ?? []) as PurchaseRow[]).map(toPurchaseRecord);
}

export async function fetchPurchase(id: string, businessId: string): Promise<PurchaseRecord | null> {
  const { data, error } = await db().from("purchases").select(PURCHASE_SELECT).eq("id", id).eq("business_id", businessId).maybeSingle();
  if (error) throw error;
  return data ? toPurchaseRecord(data as PurchaseRow) : null;
}
