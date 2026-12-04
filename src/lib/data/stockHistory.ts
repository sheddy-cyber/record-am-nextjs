"use client";

// Stock movements for a branch, read as the phone's Stock History and
// Damaged goods screens do. Roles that see costs read stock_movements (with
// costs); other staff read staff_stock_movements, which leaves costs out.
import { db } from "@/lib/client/db";
import type { Product } from "@/lib/shared/types";

export interface Movement {
  id: string;
  product_id: string;
  type: "stock_in" | "stock_out" | "adjustment" | "transfer" | "damage" | "wastage" | string;
  quantity: number;
  unit_cost?: number | null;
  total_cost?: number | null;
  reference?: string | null;
  notes?: string | null;
  created_at: string;
  product_name: string;
  unit: string;
}

const PAGE = 1000;

export async function fetchMovements(opts: {
  businessId: string;
  branchId: string;
  includeCosts: boolean;
  products: Product[];
  from?: Date;
  to?: Date;
  type?: string;
}): Promise<Movement[]> {
  const names = new Map(opts.products.map((p) => [p.id, p]));
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = opts.includeCosts
      ? db().from("stock_movements").select("*, product:products(name, unit)")
      : db().from("staff_stock_movements").select("id, business_id, branch_id, product_id, type, quantity, reference, notes, created_at");
    q = q.eq("business_id", opts.businessId).eq("branch_id", opts.branchId);
    if (opts.from) q = q.gte("created_at", opts.from.toISOString());
    if (opts.to) q = q.lte("created_at", opts.to.toISOString());
    if (opts.type) q = q.eq("type", opts.type);
    const { data, error } = await q.order("created_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as Record<string, unknown>[];
    rows.push(...chunk);
    if (chunk.length < PAGE || rows.length >= 20000) break;
  }
  return rows.map((r) => {
    const joined = r.product as { name?: string; unit?: string } | null | undefined;
    const known = names.get(String(r.product_id));
    return {
      id: String(r.id),
      product_id: String(r.product_id),
      type: String(r.type),
      quantity: Number(r.quantity) || 0,
      unit_cost: r.unit_cost == null ? null : Number(r.unit_cost),
      total_cost: r.total_cost == null ? null : Number(r.total_cost),
      reference: (r.reference as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
      created_at: String(r.created_at),
      product_name: joined?.name ?? known?.name ?? "Unknown product",
      unit: joined?.unit ?? known?.unit ?? "",
    };
  });
}
