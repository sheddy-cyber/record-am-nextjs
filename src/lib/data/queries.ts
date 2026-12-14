"use client";

// Reads, ported from the phone app's stores (businessStore, dashboardStore,
// lib/revenue, debtStore) so both apps show the same numbers for the same
// account. Every request goes through the /api/db proxy (approval checked).
import { db } from "@/lib/client/db";
import { isDebtSettlementSale } from "@/lib/shared/records";
import type {
  Customer,
  CustomerDebt,
  Expense,
  PaymentStatus,
  Product,
  RevenueActivity,
  Supplier,
} from "@/lib/shared/types";

const round = (n: number) => Number(Number(n).toFixed(2));
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
};
/** yyyy-MM-dd in the device's own day, as the phone app writes expense_date. */
export const localDateString = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ─── Products and stock ─────────────────────────────────────────────────────

/** Active products with categories and stock. Staff get the cost-free view, as on the phone. */
export async function fetchProducts(businessId: string, includeCosts: boolean): Promise<Product[]> {
  if (includeCosts) {
    const { data, error } = await db()
      .from("products")
      .select("*, category:categories(*), inventory(*)")
      .eq("is_active", true)
      .eq("business_id", businessId)
      .order("name");
    if (error) throw error;
    return (data ?? []) as Product[];
  }
  const { data, error } = await db().from("staff_products").select("*").eq("is_active", true).eq("business_id", businessId).order("name");
  if (error) throw error;
  const products = (data ?? []) as Product[];
  if (products.length === 0) return [];
  const [inv, cats] = await Promise.all([
    db().from("inventory").select("*").in("product_id", products.map((p) => p.id)),
    db().from("categories").select("*").eq("business_id", businessId),
  ]);
  if (inv.error) throw inv.error;
  if (cats.error) throw cats.error;
  const byProduct = new Map<string, NonNullable<Product["inventory"]>>();
  for (const row of inv.data ?? []) {
    const list = byProduct.get(row.product_id) ?? [];
    list.push(row);
    byProduct.set(row.product_id, list);
  }
  const catById = new Map((cats.data ?? []).map((c) => [c.id, c]));
  return products.map((p) => ({
    ...p,
    cost_price: 0,
    inventory: byProduct.get(p.id) ?? [],
    category: p.category_id ? catById.get(p.category_id) : undefined,
  }));
}

export const branchStock = (product: Product, branchId: string) =>
  round(Number(product.inventory?.find((i) => i.branch_id === branchId)?.quantity ?? 0));

/** Same rule as the phone: out at 0 or below, low at or below the reorder level. */
export function stockAlerts(products: Product[], branchId: string) {
  const tracked = products.filter((p) => p.is_active && !p.is_service);
  const out: Product[] = [];
  const low: Product[] = [];
  for (const p of tracked) {
    const stock = branchStock(p, branchId);
    if (stock <= 0) out.push(p);
    else if (stock <= Number(p.reorder_level ?? 5)) low.push(p);
  }
  return { low, out };
}

// ─── Activity (sales and debt payments, newest first) ──────────────────────

type SaleRow = {
  id: string;
  sale_number: string;
  total_amount: number;
  amount_paid: number;
  amount_owed: number;
  subtotal?: number;
  discount_amount?: number;
  payment_status: PaymentStatus;
  payment_method: RevenueActivity["payment_method"];
  cash_amount?: number;
  transfer_amount?: number;
  bank_name?: string;
  payment_account_id?: string;
  notes?: string;
  sold_by?: string;
  created_at: string;
  customer?: { name?: string; phone?: string } | null;
  items?: { product_id?: string; quantity: number; unit_price?: number; discount_amount?: number; total_price?: number; product?: { name?: string } | null }[];
};

export async function fetchActivities(
  businessId: string,
  branchId: string,
  opts: { from?: Date; to?: Date; limit?: number; includeCosts: boolean },
): Promise<RevenueActivity[]> {
  const limit = opts.limit ?? 50;
  const itemsSource = opts.includeCosts ? "sale_items" : "staff_sale_items";
  let sales = db()
    .from("sales")
    .select(
      opts.includeCosts
        ? "*, customer:customers(name, phone), items:sale_items(product_id, quantity, unit_price, discount_amount, total_price, product:products(name))"
        : "*, customer:customers(name, phone), items:staff_sale_items(product_id, quantity, unit_price, discount_amount, total_price)",
    )
    .eq("business_id", businessId)
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(limit);
  let repayments = db()
    .from("debt_repayments")
    .select(
      `id, amount, payment_method, notes, recorded_by, created_at,
       debt:customer_debts!inner(id, sale_id, customer_name, customer_phone, balance, status, business_id, branch_id,
         sale:sales(items:${itemsSource}(product_id, quantity, total_price)))`,
    )
    .eq("debt.business_id", businessId)
    .eq("debt.branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (opts.from) {
    sales = sales.gte("created_at", opts.from.toISOString());
    repayments = repayments.gte("created_at", opts.from.toISOString());
  }
  if (opts.to) {
    sales = sales.lte("created_at", opts.to.toISOString());
    repayments = repayments.lte("created_at", opts.to.toISOString());
  }
  const [s, r, active] = await Promise.all([
    sales,
    repayments,
    db().from("customer_debts").select("sale_id").eq("business_id", businessId).eq("branch_id", branchId).neq("status", "settled").not("sale_id", "is", null),
  ]);
  if (s.error) throw s.error;
  if (r.error) throw r.error;

  const saleRows = (s.data ?? []) as unknown as SaleRow[];
  type RepRow = { id: string; amount: number; payment_method: RevenueActivity["payment_method"]; notes?: string; recorded_by?: string; created_at: string; debt: { id: string; sale_id?: string; customer_name: string; customer_phone?: string; balance: number; sale?: { items?: { product_id?: string; quantity: number; total_price?: number }[] } | null } | { id: string; sale_id?: string; customer_name: string; customer_phone?: string; balance: number }[] };
  const repRows = (r.data ?? []) as unknown as RepRow[];

  // Names for line items the cost-free view can't join, and for who recorded each entry.
  const missing = new Set<string>();
  for (const sale of saleRows) for (const item of sale.items ?? []) if (!item.product?.name && item.product_id) missing.add(item.product_id);
  const names = new Map<string, string>();
  const people = new Map<string, string>();
  const userIds = [...new Set([...saleRows.map((x) => x.sold_by), ...repRows.map((x) => x.recorded_by)].filter((x): x is string => Boolean(x)))];
  const [prodRes, profRes] = await Promise.all([
    missing.size > 0
      ? db().from(opts.includeCosts ? "products" : "staff_products").select("id, name").in("id", [...missing])
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    userIds.length > 0 ? db().from("user_profiles").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);
  for (const p of (prodRes.data ?? []) as { id: string; name: string }[]) names.set(p.id, p.name);
  for (const p of (profRes.data ?? []) as { id: string; full_name: string }[]) if (p.full_name) people.set(p.id, p.full_name);
  const activeDebtSales = new Set(((active.data ?? []) as { sale_id: string }[]).map((d) => d.sale_id));

  const fromSales: RevenueActivity[] = saleRows
    .filter((sale) => !isDebtSettlementSale(sale.notes))
    .map((sale) => {
      const forgiven =
        sale.payment_status === "forgiven" ||
        Boolean(sale.notes?.includes("[Debt Forgiven]")) ||
        Boolean(sale.notes?.includes("[record-am-forgiven]")) ||
        (sale.amount_owed > 0 && !activeDebtSales.has(sale.id));
      const items = (sale.items ?? []).map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        discount_amount: item.discount_amount,
        total_price: item.total_price ?? 0,
        product_name: item.product?.name || (item.product_id ? names.get(item.product_id) : undefined) || "Item",
      }));
      return {
        id: sale.id,
        kind: "sale" as const,
        customer_name: sale.customer?.name ?? "Walk-in Customer",
        customer_phone: sale.customer?.phone,
        reference: sale.sale_number,
        total_amount: sale.total_amount,
        amount_paid: sale.amount_paid,
        amount_owed: forgiven ? 0 : sale.amount_owed,
        payment_status: forgiven ? ("forgiven" as const) : sale.payment_status,
        payment_method: sale.payment_method,
        cash_amount: sale.cash_amount,
        transfer_amount: sale.transfer_amount,
        bank_name: sale.bank_name,
        payment_account_id: sale.payment_account_id,
        subtotal: Number(sale.subtotal ?? 0),
        discount_amount: Number(sale.discount_amount ?? 0),
        notes: sale.notes,
        sold_by_name: sale.sold_by ? people.get(sale.sold_by) : undefined,
        items_summary: items.map((i) => `${i.quantity}x ${i.product_name}`).join(", ") || undefined,
        created_at: sale.created_at,
        sale_id: sale.id,
        items,
      };
    });

  const fromPayments: RevenueActivity[] = repRows.flatMap((rep) => {
    const debt = Array.isArray(rep.debt) ? rep.debt[0] : rep.debt;
    if (!debt) return [];
    return [
      {
        id: rep.id,
        kind: "debt_repayment" as const,
        customer_name: debt.customer_name,
        customer_phone: debt.customer_phone,
        reference: debt.sale_id ? "Debt Settlement" : "Debt Collection",
        total_amount: rep.amount,
        amount_paid: rep.amount,
        amount_owed: debt.balance,
        payment_status: debt.balance <= 0 ? ("paid" as const) : ("partial" as const),
        payment_method: rep.payment_method,
        notes: rep.notes,
        sold_by_name: rep.recorded_by ? people.get(rep.recorded_by) : undefined,
        created_at: rep.created_at,
        sale_id: debt.sale_id,
        debt_id: debt.id,
      },
    ];
  });

  return [...fromSales, ...fromPayments]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);
}

// ─── Home dashboard ─────────────────────────────────────────────────────────

/** Today's sales as profit needs them (owners, managers and auditors only). */
export interface ProfitSale {
  amount_paid: number;
  total_amount: number;
  items?: { product_id: string; quantity: number; cost_price?: number }[];
}

export interface Dashboard {
  todaySales: number;
  todaySalesCount: number;
  /** Null until worked out with the products' costs (see withTodayProfit), and for staff. */
  todayProfit: number | null;
  todayExpenses: number;
  outstandingDebts: number;
  recent: RevenueActivity[];
  recentDebts: CustomerDebt[];
  profitSales: ProfitSale[];
}

/** Same profit rule as the phone: selling total minus cost (product cost, else the line's cost). */
export function withTodayProfit(d: Dashboard, products: Product[], includeCosts: boolean): Dashboard {
  if (!includeCosts) return { ...d, todayProfit: null };
  const costById = new Map(products.map((p) => [p.id, Number(p.cost_price ?? 0)]));
  const profit = (d.profitSales ?? []).reduce((sum, sale) => {
    const items = sale.items ?? [];
    if (items.length === 0) return sum + Number(sale.amount_paid ?? 0);
    const cogs = items.reduce((c, item) => {
      const productCost = costById.get(item.product_id);
      const unit = productCost !== undefined && productCost > 0 ? productCost : Number(item.cost_price ?? 0);
      return c + unit * Number(item.quantity ?? 1);
    }, 0);
    return sum + (Number(sale.total_amount ?? sale.amount_paid ?? 0) - cogs);
  }, 0);
  return { ...d, todayProfit: round(profit) };
}

/**
 * The phone app's Home figures for today and this branch. Loads alongside the
 * products; profit is worked out once both are here (withTodayProfit).
 */
export async function fetchDashboard(businessId: string, branchId: string, includeCosts: boolean): Promise<Dashboard> {
  const todayStart = startOfToday().toISOString();
  const todayEnd = endOfToday().toISOString();
  const itemsTable = includeCosts ? "sale_items" : "staff_sale_items";
  const [salesRes, repRes, expRes, debtRes, debtListRes, recent] = await Promise.all([
    db()
      .from("sales")
      .select(`id, amount_paid, total_amount, notes, items:${itemsTable}(id, product_id, quantity, unit_price, cost_price, total_price)`)
      .eq("business_id", businessId)
      .eq("branch_id", branchId)
      .gte("created_at", todayStart)
      .lte("created_at", todayEnd),
    db()
      .from("debt_repayments")
      .select("amount, debt:customer_debts!inner(business_id, branch_id)")
      .eq("debt.business_id", businessId)
      .eq("debt.branch_id", branchId)
      .gte("created_at", todayStart)
      .lte("created_at", todayEnd),
    db().from("expenses").select("amount").eq("business_id", businessId).eq("branch_id", branchId).eq("expense_date", localDateString()),
    db().from("customer_debts").select("balance").eq("business_id", businessId).eq("branch_id", branchId).neq("status", "settled"),
    db().from("customer_debts").select("*").eq("business_id", businessId).eq("branch_id", branchId).neq("status", "settled").order("created_at", { ascending: false }).limit(3),
    fetchActivities(businessId, branchId, { limit: 5, includeCosts }),
  ]);
  for (const r of [salesRes, repRes, expRes, debtRes, debtListRes]) if (r.error) throw r.error;

  const sales = ((salesRes.data ?? []) as unknown as (ProfitSale & { notes?: string })[]).filter((s) => !isDebtSettlementSale(s.notes));
  const repayments = (repRes.data ?? []) as unknown as { amount: number }[];
  return {
    todaySales: round(sales.reduce((s, x) => s + Number(x.amount_paid ?? 0), 0) + repayments.reduce((s, x) => s + Number(x.amount), 0)),
    todaySalesCount: sales.length + repayments.length,
    todayProfit: null,
    todayExpenses: round(((expRes.data ?? []) as { amount: number }[]).reduce((s, x) => s + Number(x.amount), 0)),
    outstandingDebts: round(((debtRes.data ?? []) as { balance: number }[]).reduce((s, x) => s + Number(x.balance), 0)),
    recent,
    recentDebts: (debtListRes.data ?? []) as CustomerDebt[],
    profitSales: includeCosts ? sales.map(({ amount_paid, total_amount, items }) => ({ amount_paid, total_amount, items })) : [],
  };
}

// ─── Debts, customers, suppliers, expenses ──────────────────────────────────

export async function fetchOpenDebts(businessId: string, branchId: string): Promise<CustomerDebt[]> {
  const { data, error } = await db()
    .from("customer_debts")
    .select("*")
    .eq("business_id", businessId)
    .eq("branch_id", branchId)
    .neq("status", "settled")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as CustomerDebt[];
}

export async function fetchCustomers(businessId: string): Promise<Customer[]> {
  const { data, error } = await db().from("customers").select("*").eq("business_id", businessId).eq("is_active", true).order("name");
  if (error) throw error;
  return (data ?? []) as Customer[];
}

export async function fetchSuppliers(businessId: string): Promise<Supplier[]> {
  const { data, error } = await db().from("suppliers").select("*").eq("business_id", businessId).eq("is_active", true).order("name");
  if (error) throw error;
  return ((data ?? []) as (Supplier & { merged_into_id?: string | null })[]).filter((s) => !s.merged_into_id);
}

/** Expenses in a branch, newest first. Without dates: all of them. Staff see only their own, as on the phone. */
export async function fetchExpenses(businessId: string, branchId: string, fromDate?: string, toDate?: string, onlyBy?: string): Promise<Expense[]> {
  let q = db().from("expenses").select("*").eq("business_id", businessId).eq("branch_id", branchId);
  if (fromDate) q = q.gte("expense_date", fromDate);
  if (toDate) q = q.lte("expense_date", toDate);
  if (onlyBy) q = q.eq("recorded_by", onlyBy);
  const { data, error } = await q.order("expense_date", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Expense[];
}
