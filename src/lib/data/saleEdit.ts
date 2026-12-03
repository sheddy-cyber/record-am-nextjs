"use client";

// Loads a sale to edit, as the phone's record-sale screen does in edit mode:
// the sale, its customer and items from the server, or else the copy of the
// sale that was on screen when Edit was pressed (kept for this tab only).
import { db } from "@/lib/client/db";
import { isDebtForgiven } from "@/lib/shared/records";
import type { RevenueActivity } from "@/lib/shared/types";

export interface SaleToEdit {
  sale: RevenueActivity;
  /** Debt payments made on the sale since; they still count towards it. */
  paidSince: number;
  /** True when loaded from this device because the server couldn't be reached. */
  fromDevice: boolean;
}

type Row = {
  id: string;
  sale_number: string;
  total_amount: number;
  amount_paid: number;
  amount_owed: number;
  payment_status: RevenueActivity["payment_status"];
  payment_method: RevenueActivity["payment_method"];
  cash_amount?: number;
  transfer_amount?: number;
  subtotal?: number;
  discount_amount?: number;
  notes?: string;
  created_at: string;
  customer?: { name?: string; phone?: string } | null;
};

/** What was paid on the debt since, from the sale's own figures (used offline). */
const sinceFromFigures = (s: RevenueActivity) =>
  Math.max(0, Number((Number(s.total_amount) - Number(s.amount_paid ?? 0) - Number(s.amount_owed ?? 0)).toFixed(2)));

export async function loadSaleToEdit(saleId: string, includeCosts: boolean, copy: RevenueActivity | null): Promise<SaleToEdit> {
  try {
    const { data, error } = await db().from("sales").select("*, customer:customers(name, phone)").eq("id", saleId).single();
    if (error) throw error;
    const row = data as Row;
    const [items, debt] = await Promise.all([
      db()
        .from(includeCosts ? "sale_items" : "staff_sale_items")
        .select("product_id, quantity, unit_price, discount_amount, total_price")
        .eq("sale_id", saleId),
      db().from("customer_debts").select("id").eq("sale_id", saleId).maybeSingle(),
    ]);
    if (items.error) throw items.error;
    let paidSince = 0;
    const debtId = (debt.data as { id: string } | null)?.id;
    if (debtId) {
      const reps = await db().from("debt_repayments").select("amount").eq("debt_id", debtId);
      paidSince = ((reps.data ?? []) as { amount: number }[]).reduce((sum, r) => sum + Number(r.amount), 0);
    }
    const sale: RevenueActivity = {
      id: row.id,
      kind: "sale",
      customer_name: row.customer?.name ?? "Walk-in Customer",
      customer_phone: row.customer?.phone,
      reference: row.sale_number,
      total_amount: row.total_amount,
      amount_paid: row.amount_paid,
      amount_owed: row.amount_owed,
      payment_status: isDebtForgiven(row.payment_status, row.notes) ? "forgiven" : row.payment_status,
      payment_method: row.payment_method,
      cash_amount: row.cash_amount,
      transfer_amount: row.transfer_amount,
      subtotal: Number(row.subtotal ?? 0),
      discount_amount: Number(row.discount_amount ?? 0),
      notes: row.notes,
      created_at: row.created_at,
      sale_id: row.id,
      items: ((items.data ?? []) as NonNullable<RevenueActivity["items"]>).map((i) => ({ ...i, product_name: i.product_name ?? "Item" })),
    };
    return { sale, paidSince: Number(paidSince.toFixed(2)), fromDevice: false };
  } catch (err) {
    const offline = !navigator.onLine || /fetch|network/i.test(String((err as Error)?.message ?? ""));
    if (offline && copy) return { sale: copy, paidSince: sinceFromFigures(copy), fromDevice: true };
    if (offline) throw new Error("You're offline and this sale isn't on this device. Open it from the Sales list to edit it offline.");
    throw err;
  }
}
