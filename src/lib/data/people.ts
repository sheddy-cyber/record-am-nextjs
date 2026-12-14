"use client";

// Customers and suppliers, loaded the way the phone app's customer and
// supplier stores do (store/customerStore.ts, store/supplierStore.ts): the
// business's active people, with totals worked out from their sales or
// purchases and what is still owed. Row-level security decides what each
// role sees (staff only see their own branch's sales and debts).
import { db } from "@/lib/client/db";
import { itemsSummary, PURCHASE_SELECT, toPurchaseRecord, type PurchaseRecord, type PurchaseRow } from "./purchases";
import { buildCustomerStatement, type CustomerStatement } from "@/lib/shared/customerStatement";
import { readForgivenTag } from "@/lib/shared/noteTags";
import { paymentReceiptNumber } from "@/lib/shared/receiptFigures";
import { isDebtForgiven } from "@/lib/shared/records";
import type { Customer, CustomerDebt, RevenueActivity, Supplier, SupplierDebt } from "@/lib/shared/types";

export interface CustomerWithStats extends Customer {
  total_spent: number;
  total_transactions: number;
  outstanding_debt: number;
  last_purchase?: string;
}

export interface SupplierWithStats extends Supplier {
  total_purchased: number;
  purchase_count: number;
  outstanding: number;
  last_purchase?: string;
}

const PAGE = 1000;
/** Every row of a query, a page at a time (PostgREST returns at most 1000). */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as T[];
    rows.push(...chunk);
    if (chunk.length < PAGE || rows.length >= 20000) return rows;
  }
}

// ─── Customers ──────────────────────────────────────────────────────────────

export async function fetchCustomersWithStats(businessId: string): Promise<CustomerWithStats[]> {
  const [customers, sales, debts] = await Promise.all([
    db().from("customers").select("*").eq("business_id", businessId).eq("is_active", true).order("name"),
    allPages<{ customer_id: string; total_amount: number; created_at: string }>((from, to) =>
      db().from("sales").select("customer_id, total_amount, created_at").eq("business_id", businessId).not("customer_id", "is", null).order("id").range(from, to),
    ),
    allPages<{ customer_id: string; balance: number }>((from, to) =>
      db()
        .from("customer_debts")
        .select("customer_id, balance")
        .eq("business_id", businessId)
        .not("customer_id", "is", null)
        .neq("status", "settled")
        .order("id")
        .range(from, to),
    ),
  ]);
  if (customers.error) throw customers.error;
  const spent = new Map<string, { total: number; count: number; last?: string }>();
  for (const s of sales) {
    const e = spent.get(s.customer_id) ?? { total: 0, count: 0 };
    e.total += Number(s.total_amount) || 0;
    e.count += 1;
    if (!e.last || s.created_at > e.last) e.last = s.created_at;
    spent.set(s.customer_id, e);
  }
  const owed = new Map<string, number>();
  for (const d of debts) owed.set(d.customer_id, (owed.get(d.customer_id) ?? 0) + (Number(d.balance) || 0));
  return ((customers.data ?? []) as Customer[]).map((c) => ({
    ...c,
    total_spent: spent.get(c.id)?.total ?? 0,
    total_transactions: spent.get(c.id)?.count ?? 0,
    outstanding_debt: owed.get(c.id) ?? 0,
    last_purchase: spent.get(c.id)?.last,
  }));
}

type SaleRow = {
  id: string;
  branch_id: string;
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
  items?: { product_id?: string; quantity: number; unit_price?: number; discount_amount?: number; total_price?: number; product?: { name?: string } | null }[];
};

/** A customer's sales as the activity rows the Sales screen shows (so they can be opened, edited and receipted). */
async function customerSales(customer: Customer, businessId: string, includeCosts: boolean, debts: CustomerDebt[], limit: number, range?: { from?: string; to?: string }) {
  let query = db()
    .from("sales")
    .select(
      includeCosts
        ? "*, items:sale_items(product_id, quantity, unit_price, discount_amount, total_price, product:products(name))"
        : "*, items:staff_sale_items(product_id, quantity, unit_price, discount_amount, total_price)",
    )
    .eq("business_id", businessId)
    .eq("customer_id", customer.id);
  // A date range is whole local days (as the phone's filter).
  if (range?.from) query = query.gte("created_at", new Date(`${range.from}T00:00:00`).toISOString());
  if (range?.to) query = query.lte("created_at", new Date(`${range.to}T23:59:59.999`).toISOString());
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  const rows = (data ?? []) as unknown as SaleRow[];
  const missing = new Set<string>();
  for (const s of rows) for (const i of s.items ?? []) if (!i.product?.name && i.product_id) missing.add(i.product_id);
  const names = new Map<string, string>();
  if (missing.size > 0) {
    const res = await db().from(includeCosts ? "products" : "staff_products").select("id, name").in("id", [...missing]);
    for (const p of (res.data ?? []) as { id: string; name: string }[]) names.set(p.id, p.name);
  }
  const openDebtSales = new Set(debts.filter((d) => d.status !== "settled" && d.sale_id).map((d) => d.sale_id!));
  return rows.map((sale): RevenueActivity => {
    const forgiven = isDebtForgiven(sale.payment_status, sale.notes) || (sale.amount_owed > 0 && !openDebtSales.has(sale.id));
    const items = (sale.items ?? []).map((i) => ({
      product_id: i.product_id,
      quantity: i.quantity,
      unit_price: i.unit_price,
      discount_amount: i.discount_amount,
      total_price: i.total_price ?? 0,
      product_name: i.product?.name || (i.product_id ? names.get(i.product_id) : undefined) || "Item",
    }));
    return {
      id: sale.id,
      kind: "sale",
      customer_name: customer.name,
      customer_phone: customer.phone,
      reference: sale.sale_number,
      total_amount: sale.total_amount,
      amount_paid: sale.amount_paid,
      amount_owed: forgiven ? 0 : sale.amount_owed,
      payment_status: forgiven ? "forgiven" : sale.payment_status,
      payment_method: sale.payment_method,
      cash_amount: sale.cash_amount,
      transfer_amount: sale.transfer_amount,
      subtotal: Number(sale.subtotal ?? 0),
      discount_amount: Number(sale.discount_amount ?? 0),
      notes: sale.notes,
      items_summary: items.map((i) => `${i.quantity}x ${i.product_name}`).join(", ") || undefined,
      created_at: sale.created_at,
      sale_id: sale.id,
      items,
    };
  });
}

export interface CustomerDetail {
  customer: Customer;
  sales: RevenueActivity[];
  debts: CustomerDebt[];
}

export async function fetchCustomerDetail(customerId: string, businessId: string, includeCosts: boolean): Promise<CustomerDetail | null> {
  const [c, d] = await Promise.all([
    db().from("customers").select("*").eq("id", customerId).eq("business_id", businessId).maybeSingle(),
    db().from("customer_debts").select("*").eq("customer_id", customerId).order("created_at", { ascending: false }),
  ]);
  if (c.error) throw c.error;
  if (d.error) throw d.error;
  if (!c.data) return null;
  const customer = c.data as Customer;
  const debts = (d.data ?? []) as CustomerDebt[];
  return { customer, debts, sales: await customerSales(customer, businessId, includeCosts, debts, 30) };
}

/** A customer's sales between two days (the phone's date filter on a customer). */
export async function fetchCustomerSalesInRange(detail: CustomerDetail, businessId: string, includeCosts: boolean, from: string, to: string) {
  return customerSales(detail.customer, businessId, includeCosts, detail.debts, 500, { from, to });
}

/** The phone's customer statement: every sale and payment in date order, with the balance after each (for a period: opening balance brought forward). */
export async function fetchCustomerStatement(detail: CustomerDetail, businessId: string, includeCosts: boolean, period?: { from?: string; to?: string }): Promise<CustomerStatement> {
  const sales = await customerSales(detail.customer, businessId, includeCosts, detail.debts, 500);
  const debtSale = new Map(detail.debts.map((d) => [d.id, d.sale_id ?? null]));
  const saleNumber = new Map(sales.map((s) => [s.id, s.reference]));
  const debtIds = detail.debts.map((d) => d.id);
  const payments = debtIds.length
    ? (((await db().from("debt_repayments").select("id, debt_id, amount, created_at").in("debt_id", debtIds)).data ?? []) as {
        id: string;
        debt_id: string;
        amount: number;
        created_at: string;
      }[])
    : [];
  return buildCustomerStatement({
    sales: sales.map((s) => ({
      id: s.id,
      reference: s.reference,
      description: s.items_summary || "Sale",
      created_at: s.created_at,
      total: Number(s.total_amount) || 0,
      paidAtSale: Number(s.amount_paid) || 0,
      forgiven: s.payment_status === "forgiven",
      forgivenAmount: readForgivenTag(s.notes)?.amount ?? null,
      forgivenAt: readForgivenTag(s.notes)?.at ?? null,
    })),
    payments: payments.map((p) => {
      const saleId = debtSale.get(p.debt_id) ?? null;
      return {
        id: p.id,
        reference: paymentReceiptNumber(p.id),
        created_at: p.created_at,
        amount: Number(p.amount) || 0,
        saleId,
        saleReference: saleId ? (saleNumber.get(saleId) ?? null) : null,
      };
    }),
    from: period?.from ?? null,
    to: period?.to ?? null,
  });
}

// ─── Suppliers ──────────────────────────────────────────────────────────────

export async function fetchSuppliersWithStats(businessId: string): Promise<SupplierWithStats[]> {
  const [suppliers, purchases, debts] = await Promise.all([
    db().from("suppliers").select("*").eq("business_id", businessId).eq("is_active", true).is("merged_into_id", null).order("name"),
    allPages<{ supplier_id: string; total_amount: number; purchase_date: string; created_at: string }>((from, to) =>
      db()
        .from("purchases")
        .select("supplier_id, total_amount, purchase_date, created_at")
        .eq("business_id", businessId)
        .not("supplier_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    allPages<{ supplier_id: string; balance: number }>((from, to) =>
      db()
        .from("supplier_debts")
        .select("supplier_id, balance")
        .eq("business_id", businessId)
        .not("supplier_id", "is", null)
        .neq("status", "settled")
        .order("id")
        .range(from, to),
    ),
  ]);
  if (suppliers.error) throw suppliers.error;
  const bought = new Map<string, { total: number; count: number; last?: string }>();
  for (const p of purchases) {
    const e = bought.get(p.supplier_id) ?? { total: 0, count: 0 };
    e.total += Number(p.total_amount) || 0;
    e.count += 1;
    const day = p.purchase_date || p.created_at;
    if (!e.last || day > e.last) e.last = day;
    bought.set(p.supplier_id, e);
  }
  const owed = new Map<string, number>();
  for (const d of debts) owed.set(d.supplier_id, (owed.get(d.supplier_id) ?? 0) + (Number(d.balance) || 0));
  return ((suppliers.data ?? []) as Supplier[]).map((s) => ({
    ...s,
    total_purchased: bought.get(s.id)?.total ?? 0,
    purchase_count: bought.get(s.id)?.count ?? 0,
    outstanding: owed.get(s.id) ?? 0,
    last_purchase: bought.get(s.id)?.last,
  }));
}

export interface SupplierDetail {
  supplier: Supplier;
  purchases: (PurchaseRecord & { items_summary: string })[];
  debts: SupplierDebt[];
}

export async function fetchSupplierDetail(supplierId: string, businessId: string): Promise<SupplierDetail | null> {
  const [s, p, d] = await Promise.all([
    db().from("suppliers").select("*").eq("id", supplierId).eq("business_id", businessId).maybeSingle(),
    db()
      .from("purchases")
      .select(PURCHASE_SELECT)
      .eq("business_id", businessId)
      .eq("supplier_id", supplierId)
      .order("purchase_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    db().from("supplier_debts").select("*").eq("supplier_id", supplierId).neq("status", "settled").order("created_at", { ascending: false }),
  ]);
  if (s.error) throw s.error;
  if (p.error) throw p.error;
  if (!s.data) return null;
  return {
    supplier: s.data as Supplier,
    debts: (d.data ?? []) as SupplierDebt[],
    purchases: ((p.data ?? []) as PurchaseRow[]).map((row) => {
      const r = toPurchaseRecord(row);
      return { ...r, items_summary: itemsSummary(r) };
    }),
  };
}
