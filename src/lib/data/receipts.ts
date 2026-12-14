"use client";

// Receipts, as the phone app's Sales screen builds them (app/(app)/(tabs)/
// _sales.tsx generateSaleReceipt / generateRepaymentReceipt): the sale with
// its items, and its debt and that debt's payments, so the receipt shows the
// sale as it was made and a payment receipt shows the balance as it stood at
// that payment. Offline, the copy of the record already on screen is used.
import { db } from "@/lib/client/db";
import { readForgivenTag } from "@/lib/shared/noteTags";
import { readMixedPaymentNote } from "@/lib/shared/records";
import { cleanSaleNotes } from "@/lib/shared/records";
import {
  mergedReceiptFigures,
  paymentReceiptFigures,
  paymentReceiptNumber,
  saleReceiptFigures,
  type PaymentLine,
  type ReceiptDebtRow,
  type ReceiptFigures,
  type ReceiptItemRow,
  type RecordedSplit,
  receiptItemLines,
} from "@/lib/shared/receiptFigures";
import type { RevenueActivity } from "@/lib/shared/types";

export interface ReceiptView {
  number: string;
  createdAt: string;
  /** Payment receipts: the sale the debt came from. */
  forSaleNumber?: string | null;
  customer?: { name?: string | null; phone?: string | null } | null;
  items: ReceiptItemRow[];
  figures: ReceiptFigures;
  notes?: string | null;
  /** A combined receipt: the sale numbers it adds together. */
  mergedFrom?: string[];
}

/** The cash/transfer split kept in an older record's note, if any. */
export function splitFromNote(notes?: string | null): RecordedSplit | null {
  const found = readMixedPaymentNote(notes);
  return found.cashAmount == null && found.transferAmount == null
    ? null
    : { cash: found.cashAmount ?? null, transfer: found.transferAmount ?? null };
}

function forgivenFrom(sale: { payment_status?: string | null; notes?: string | null }) {
  const tag = readForgivenTag(sale.notes);
  if (tag) return { amount: tag.amount };
  return sale.payment_status === "forgiven" ? { amount: null } : null;
}

type SaleRow = Parameters<typeof saleReceiptFigures>[0]["sale"] & {
  id: string;
  sale_number: string;
  created_at: string;
  notes?: string | null;
  customer?: { name?: string | null; phone?: string | null } | null;
  items?: ReceiptItemRow[];
};

async function namedItems(saleId: string, includeCosts: boolean): Promise<ReceiptItemRow[]> {
  if (includeCosts) {
    const { data, error } = await db().from("sale_items").select("*, product:products(name)").eq("sale_id", saleId);
    if (error) throw error;
    return (data ?? []) as ReceiptItemRow[];
  }
  // Staff read the cost-free copies.
  const { data, error } = await db().from("staff_sale_items").select("*").eq("sale_id", saleId);
  if (error) throw error;
  const items = (data ?? []) as ReceiptItemRow[];
  const ids = [...new Set(items.map((i) => i.product_id).filter((x): x is string => Boolean(x)))];
  if (ids.length === 0) return items;
  const { data: names } = await db().from("staff_products").select("id, name").in("id", ids);
  const byId = new Map(((names ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  return items.map((i) => ({ ...i, product: { name: i.product_id ? byId.get(i.product_id) : undefined } }));
}

async function debtPayments(debtId: string): Promise<PaymentLine[] | null> {
  const { data, error } = await db().from("debt_repayments").select("id, amount, created_at").eq("debt_id", debtId);
  if (error) return null;
  return (data ?? []) as PaymentLine[];
}

export async function loadSaleReceipt(saleId: string, includeCosts: boolean): Promise<ReceiptView> {
  const { data, error } = await db().from("sales").select("*, customer:customers(name, phone)").eq("id", saleId).single();
  if (error) throw error;
  const sale = data as SaleRow;
  const [items, debtRes] = await Promise.all([
    namedItems(saleId, includeCosts),
    db().from("customer_debts").select("id, original_amount, amount_paid, balance").eq("sale_id", saleId).maybeSingle(),
  ]);
  const debt = (debtRes.data ?? null) as (ReceiptDebtRow & { id: string }) | null;
  const payments = debt ? await debtPayments(debt.id) : null;
  return {
    number: sale.sale_number,
    createdAt: sale.created_at,
    customer: sale.customer,
    items,
    notes: sale.notes,
    figures: saleReceiptFigures({ sale, debt, payments, forgiven: forgivenFrom(sale), noteSplit: splitFromNote(sale.notes) }),
  };
}

export async function loadPaymentReceipt(repaymentId: string, includeCosts: boolean): Promise<ReceiptView> {
  const { data, error } = await db()
    .from("debt_repayments")
    .select("*, debt:customer_debts(id, original_amount, amount_paid, balance, customer_name, customer_phone, status, sale_id)")
    .eq("id", repaymentId)
    .single();
  if (error) throw error;
  const repayment = data as PaymentLine & {
    notes?: string | null;
    payment_method?: string | null;
    cash_amount?: number | null;
    transfer_amount?: number | null;
    bank_name?: string | null;
    debt: (ReceiptDebtRow & { id: string; customer_name: string; customer_phone?: string | null; sale_id?: string | null }) | null;
  };
  const debt = Array.isArray(repayment.debt) ? repayment.debt[0] : repayment.debt;
  if (!debt) throw new Error("The debt for this payment no longer exists.");
  let sale: SaleRow | null = null;
  let items: ReceiptItemRow[] = [];
  if (debt.sale_id) {
    const res = await db().from("sales").select("*, customer:customers(name, phone)").eq("id", debt.sale_id).maybeSingle();
    sale = (res.data ?? null) as SaleRow | null;
    if (sale) items = await namedItems(sale.id, includeCosts).catch(() => []);
  }
  const payments = await debtPayments(debt.id);
  return {
    // Its own number: a payment never shares the sale's receipt number.
    number: paymentReceiptNumber(repayment.id),
    forSaleNumber: sale?.sale_number ?? null,
    createdAt: repayment.created_at,
    customer: sale?.customer ?? { name: debt.customer_name, phone: debt.customer_phone ?? null },
    items,
    // The payment's own note; the sale's note belongs on the sale's receipt.
    notes: repayment.notes,
    figures: paymentReceiptFigures({
      payment: repayment,
      payments,
      sale,
      debt,
      paymentNoteSplit: splitFromNote(repayment.notes),
    }),
  };
}

/** Offline: the receipt from the copy of the record on screen (no debt history). */
export function receiptFromActivity(a: RevenueActivity): ReceiptView {
  const items: ReceiptItemRow[] = (a.items ?? []).map((i) => ({
    product_id: i.product_id,
    product_name: i.product_name,
    quantity: i.quantity,
    unit_price: i.unit_price,
    total_price: i.total_price,
    discount_amount: i.discount_amount,
  }));
  if (a.kind === "debt_repayment") {
    const owedAfter = Number(a.amount_owed ?? 0);
    const paid = Number(a.amount_paid ?? 0);
    return {
      number: paymentReceiptNumber(a.id),
      createdAt: a.created_at,
      customer: { name: a.customer_name, phone: a.customer_phone },
      items: [],
      notes: a.notes,
      figures: paymentReceiptFigures({
        payment: { id: a.id, amount: paid, created_at: a.created_at, payment_method: a.payment_method },
        payments: null,
        sale: null,
        debt: { original_amount: owedAfter + paid, amount_paid: paid, balance: owedAfter },
        paymentNoteSplit: splitFromNote(a.notes),
      }),
    };
  }
  return {
    number: a.reference,
    createdAt: a.created_at,
    customer: a.customer_name && a.customer_name !== "Walk-in Customer" ? { name: a.customer_name, phone: a.customer_phone } : null,
    items,
    notes: a.notes,
    figures: saleReceiptFigures({
      sale: a,
      forgiven: forgivenFrom(a),
      noteSplit: splitFromNote(a.notes),
    }),
  };
}

/** The receipt for a sale or payment: from the server, or the copy on screen when offline. */
export async function loadReceipt(a: RevenueActivity, includeCosts: boolean): Promise<{ view: ReceiptView; fromDevice: boolean }> {
  try {
    const view = a.kind === "sale" ? await loadSaleReceipt(a.sale_id ?? a.id, includeCosts) : await loadPaymentReceipt(a.id, includeCosts);
    return { view, fromDevice: false };
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const offline = !navigator.onLine || status === 0 || /fetch|network/i.test(String((err as Error)?.message ?? ""));
    if (!offline) throw err;
    return { view: receiptFromActivity(a), fromDevice: true };
  }
}

const WALK_IN = /^walk[- ]?in( customer)?$/i;

/**
 * One receipt for several sales (the phone's Merge receipt): each sale's
 * figures added together, items with the same name and price grouped, and
 * the named customer if any. Nothing is saved; it is a receipt to share.
 */
export async function loadMergedReceipt(sales: RevenueActivity[], includeCosts: boolean): Promise<{ view: ReceiptView; fromDevice: boolean }> {
  const parts = await Promise.all(sales.map((a) => loadReceipt(a, includeCosts)));
  // Oldest first, as they were sold.
  parts.sort((x, y) => x.view.createdAt.localeCompare(y.view.createdAt));
  const figures = mergedReceiptFigures(parts.map((p) => p.view.figures));

  const grouped = new Map<string, ReceiptItemRow>();
  for (const { view } of parts) {
    // Lines as each receipt shows them (scaled when more than the total was paid).
    for (const line of receiptItemLines(view.items, view.figures)) {
      const key = `${line.name.trim().toLowerCase()}__${line.unitPrice}`;
      const found = grouped.get(key);
      if (found) {
        found.quantity = Number(found.quantity) + line.quantity;
        found.total_price = Math.round((Number(found.total_price) + line.lineTotal) * 100) / 100;
        found.discount_amount = Number(found.discount_amount) + line.discount;
      } else {
        grouped.set(key, { id: key, product_name: line.name, quantity: line.quantity, unit_price: line.unitPrice, total_price: line.lineTotal, discount_amount: line.discount });
      }
    }
  }

  const customer =
    parts.map((p) => p.view.customer).find((c) => c?.name?.trim() && !WALK_IN.test(c.name.trim())) ??
    parts.map((p) => p.view.customer).find((c) => c?.name?.trim()) ??
    null;
  const notes = parts
    .map((p) => cleanSaleNotes(p.view.notes))
    .filter((n) => n && !n.toLowerCase().startsWith("combined receipt for"))
    .join(" · ");
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const number = `MRG-${dd}${mm}-${Math.floor(1000 + Math.random() * 9000)}`;
  return {
    view: {
      number,
      createdAt: now.toISOString(),
      customer,
      items: [...grouped.values()],
      notes: notes || null,
      // The lines above are already scaled for any overpaid sale; scaling the
      // combined lines again would spread one sale's overpayment over all.
      figures: { ...figures, overpaid: false },
      mergedFrom: parts.map((p) => p.view.number),
    },
    fromDevice: parts.some((p) => p.fromDevice),
  };
}
