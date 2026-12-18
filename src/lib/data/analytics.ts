"use client";

// Analytics for one branch over a period, worked out as the phone's analytics
// store does (store/analyticsStore.ts fetchAnalytics): revenue is cash
// collected (sales paid plus debt payments), profit comes from the sale lines
// at each product's cost, stock is valued as it stood at the end of the period.
// One difference: every row is read (the phone reads at most 1000 of each).
import { useEffect, useState } from "react";
import { db } from "@/lib/client/db";
import { fromDayString, shortDay } from "@/lib/shared/dateRanges";
import { isDebtSettlementSale } from "@/lib/shared/records";
import { stockWorth } from "@/lib/shared/stockWorth";
import type { Product } from "@/lib/shared/types";

export type DateRange = "7days" | "30days" | "this_month" | "this_week" | "all" | string; // or 'yyyy-MM-dd_yyyy-MM-dd' (custom), 'YYYY-MM'

export interface SalesTrendPoint {
  date: string;
  label: string;
  revenue: number;
  profit: number;
  transactions: number;
}
export interface TopProduct {
  product_id: string;
  product_name: string;
  total_qty: number;
  total_revenue: number;
  total_profit: number;
}
export interface ExpenseBreakdown {
  category: string;
  total: number;
  percentage: number;
}
export interface AnalyticsSummary {
  total_revenue: number;
  gross_profit: number;
  net_profit: number;
  total_expenses: number;
  total_discounts: number;
  total_transactions: number;
  avg_transaction_value: number;
  prev_revenue: number;
  revenue_growth: number;
  historical_stock_items: number;
  historical_stock_value: number;
  historical_stock_cost_value: number;
  historical_stock_missing_cost: number;
}
export interface Analytics {
  summary: AnalyticsSummary;
  salesTrend: SalesTrendPoint[];
  allProducts: TopProduct[];
  topProducts: TopProduct[];
  expenseBreakdown: ExpenseBreakdown[];
}

// ─── Periods (date-fns rules the phone uses, weeks start on Monday) ────────

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
const startOfWeek = (d: Date) => startOfDay(addDays(d, -((d.getDay() + 6) % 7)));
const endOfWeek = (d: Date) => endOfDay(addDays(startOfWeek(d), 6));
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ─── Custom periods (as the phone: store/analyticsStore.ts) ───────────────
// A custom period is its first and last day, both included: '2026-12-01_2026-12-18'.

const CUSTOM = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;
export const customRange = (from: string, to: string): DateRange => `${from}_${to}`;
export function customDays(range: DateRange): { from: string; to: string } | null {
  const m = CUSTOM.exec(range);
  return m ? { from: m[1], to: m[2] } : null;
}
/** "Last 7 days", or for a custom period "3 Nov – 20 Nov" (with the year when it isn't this year). */
export function rangeLabel(range: DateRange): string {
  const days = customDays(range);
  if (!days) return rangeOptions().find((o) => o.key === range)?.label ?? "";
  const year = new Date().getFullYear();
  return days.from === days.to ? shortDay(days.from, year) : `${shortDay(days.from, year)} – ${shortDay(days.to, year)}`;
}
/** All time, and custom periods over three months, chart a point per month; the rest a point per day. */
export function trendByMonth(range: DateRange): boolean {
  if (range === "all") return true;
  const days = customDays(range);
  return !!days && (fromDayString(days.to).getTime() - fromDayString(days.from).getTime()) / 86400000 > 92;
}

export function dateBounds(range: DateRange, now = new Date()) {
  const custom = customDays(range);
  if (custom) {
    // Compared with the same number of days just before it.
    const from = startOfDay(fromDayString(custom.from));
    const to = endOfDay(fromDayString(custom.to));
    const days = Math.round((startOfDay(to).getTime() - from.getTime()) / 86400000) + 1;
    return { from, to, prevFrom: addDays(from, -days), prevTo: endOfDay(addDays(from, -1)) };
  }
  if (/^\d{4}-\d{2}$/.test(range)) {
    const [y, m] = range.split("-").map(Number);
    const date = new Date(y, m - 1, 1);
    const prev = new Date(y, m - 2, 1);
    return { from: startOfMonth(date), to: endOfMonth(date), prevFrom: startOfMonth(prev), prevTo: endOfMonth(prev) };
  }
  switch (range) {
    case "all":
      // Everything recorded, up to today. There is nothing before it to compare with.
      return { from: new Date(2000, 0, 1), to: endOfDay(now), prevFrom: new Date(1999, 0, 1), prevTo: new Date(1999, 0, 1) };
    case "7days":
      return { from: startOfDay(addDays(now, -6)), to: endOfDay(now), prevFrom: startOfDay(addDays(now, -13)), prevTo: endOfDay(addDays(now, -7)) };
    case "this_week":
      return { from: startOfWeek(now), to: endOfWeek(now), prevFrom: startOfWeek(addDays(now, -7)), prevTo: endOfWeek(addDays(now, -7)) };
    case "this_month":
      // The phone compares with the month 30 days back.
      return { from: startOfMonth(now), to: endOfMonth(now), prevFrom: startOfMonth(addDays(now, -30)), prevTo: endOfMonth(addDays(now, -30)) };
    case "30days":
    default:
      return { from: startOfDay(addDays(now, -29)), to: endOfDay(now), prevFrom: startOfDay(addDays(now, -59)), prevTo: endOfDay(addDays(now, -30)) };
  }
}

/** The phone's period pills. */
export function rangeOptions(): { key: DateRange; label: string }[] {
  return [
    { key: "7days", label: "Last 7 days" },
    { key: "this_week", label: "This week" },
    { key: "this_month", label: "This month" },
    { key: "30days", label: "Last 30 days" },
    { key: "all", label: "All time" },
  ];
}

// ─── Loading ────────────────────────────────────────────────────────────────

const PAGE = 1000;
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as T[];
    rows.push(...chunk);
    if (chunk.length < PAGE || rows.length >= 50000) return rows;
  }
}

type SaleRow = { id: string; amount_paid: number; created_at: string; notes?: string | null; discount_amount?: number | null };
type RepaymentRow = { id: string; amount: number; created_at: string };
type ItemRow = {
  id: string;
  sale_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  cost_price?: number | null;
  total_price: number;
  product?: { id: string; name: string; cost_price?: number | null } | null;
  sale: { created_at: string };
};

export async function fetchAnalytics(businessId: string, branchId: string, range: DateRange, products: Product[]): Promise<Analytics> {
  const { from, to, prevFrom, prevTo } = dateBounds(range);
  const [fromISO, toISO, prevFromISO, prevToISO] = [from, to, prevFrom, prevTo].map((d) => d.toISOString());

  const [currentSales, prevSales, currentRepayments, prevRepayments, expenses, saleItems, futureMovements] = await Promise.all([
    allPages<SaleRow>((a, b) =>
      db().from("sales").select("id, amount_paid, created_at, notes, discount_amount").eq("business_id", businessId).eq("branch_id", branchId).gte("created_at", fromISO).lte("created_at", toISO).order("id").range(a, b),
    ),
    allPages<SaleRow>((a, b) =>
      db().from("sales").select("id, amount_paid, notes").eq("business_id", businessId).eq("branch_id", branchId).gte("created_at", prevFromISO).lte("created_at", prevToISO).order("id").range(a, b),
    ),
    allPages<RepaymentRow>((a, b) =>
      db()
        .from("debt_repayments")
        .select("id, amount, created_at, debt:customer_debts!inner(business_id, branch_id)")
        .eq("debt.business_id", businessId)
        .eq("debt.branch_id", branchId)
        .gte("created_at", fromISO)
        .lte("created_at", toISO)
        .order("id")
        .range(a, b),
    ),
    allPages<RepaymentRow>((a, b) =>
      db()
        .from("debt_repayments")
        .select("id, amount, debt:customer_debts!inner(business_id, branch_id)")
        .eq("debt.business_id", businessId)
        .eq("debt.branch_id", branchId)
        .gte("created_at", prevFromISO)
        .lte("created_at", prevToISO)
        .order("id")
        .range(a, b),
    ),
    allPages<{ category: string; amount: number }>((a, b) =>
      db().from("expenses").select("id, category, amount").eq("business_id", businessId).eq("branch_id", branchId).gte("expense_date", ymd(from)).lte("expense_date", ymd(to)).order("id").range(a, b),
    ),
    allPages<ItemRow>((a, b) =>
      db()
        .from("sale_items")
        .select("id, sale_id, product_id, quantity, unit_price, cost_price, total_price, product:products(id, name, cost_price), sale:sales!inner(created_at, business_id, branch_id)")
        .eq("sale.business_id", businessId)
        .eq("sale.branch_id", branchId)
        .gte("sale.created_at", fromISO)
        .lte("sale.created_at", toISO)
        .order("id")
        .range(a, b),
    ),
    allPages<{ product_id: string; quantity: number; type: string }>((a, b) =>
      db().from("stock_movements").select("id, product_id, quantity, type").eq("business_id", businessId).eq("branch_id", branchId).gt("created_at", toISO).order("id").range(a, b),
    ),
  ]);

  const stock = stockWorth(products, branchId, futureMovements);
  const num = (n: unknown) => Number(n ?? 0) || 0;

  const revenueSales = currentSales.filter((s) => !isDebtSettlementSale(s.notes));
  const prevRevenueSales = prevSales.filter((s) => !isDebtSettlementSale(s.notes));
  const totalRevenue = revenueSales.reduce((s, r) => s + num(r.amount_paid), 0) + currentRepayments.reduce((s, r) => s + num(r.amount), 0);
  const totalDiscounts = revenueSales.reduce((s, r) => s + num(r.discount_amount), 0);
  const totalExpenses = expenses.reduce((s, r) => s + num(r.amount), 0);
  const prevRevenue = prevRevenueSales.reduce((s, r) => s + num(r.amount_paid), 0) + prevRepayments.reduce((s, r) => s + num(r.amount), 0);

  // The product's cost now, else the cost saved on the line (the phone's rule).
  const productCost = new Map(products.map((p) => [p.id, num(p.cost_price)]));
  const itemCost = (i: ItemRow) => {
    const pid = i.product_id ?? i.product?.id;
    const c = pid ? productCost.get(pid) : undefined;
    if (c !== undefined && c > 0) return c;
    const raw = num(i.cost_price);
    if (raw > 0) return raw;
    return num(i.product?.cost_price);
  };
  const saleIds = new Set(currentSales.map((s) => s.id));
  const cogs = saleItems.filter((i) => saleIds.has(i.sale_id)).reduce((s, i) => s + itemCost(i) * num(i.quantity), 0);
  const grossProfit = totalRevenue - cogs;
  const netProfit = grossProfit - totalExpenses;
  const transactions = revenueSales.length + currentRepayments.length;

  // Trend: a point per day, or per month for long periods (trendByMonth). All
  // time starts at the first month with a sale or payment.
  const monthly = trendByMonth(range);
  const short = range === "7days" || range === "this_week";
  const label = (d: Date) =>
    new Intl.DateTimeFormat("en-US", monthly ? { month: "short", year: "2-digit" } : short ? { weekday: "short" } : { month: "short", day: "numeric" }).format(d);
  const key = (d: Date) => (monthly ? ymd(d).slice(0, 7) : ymd(d));
  const trend = new Map<string, { date: Date; revenue: number; profit: number; transactions: number }>();
  if (monthly) {
    let first = range === "all" ? to.getTime() : from.getTime();
    if (range === "all") {
      for (const r of [...revenueSales, ...currentRepayments]) {
        const t = new Date(r.created_at).getTime();
        if (t < first) first = t;
      }
    }
    for (let d = startOfMonth(new Date(first)); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) trend.set(key(d), { date: d, revenue: 0, profit: 0, transactions: 0 });
  } else {
    for (let d = startOfDay(from); d <= to; d = addDays(d, 1)) trend.set(key(d), { date: d, revenue: 0, profit: 0, transactions: 0 });
  }
  const bump = (iso: string, revenue: number, profit: number, count: number) => {
    const e = trend.get(key(new Date(iso)));
    if (!e) return;
    e.revenue += revenue;
    e.profit += profit;
    e.transactions += count;
  };
  for (const s of revenueSales) bump(s.created_at, num(s.amount_paid), 0, 1);
  for (const r of currentRepayments) bump(r.created_at, num(r.amount), 0, 1);
  for (const i of saleItems) bump(i.sale.created_at, 0, (num(i.unit_price) - itemCost(i)) * num(i.quantity), 0);
  const salesTrend = [...trend.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, e]) => ({ date, label: label(e.date), revenue: e.revenue, profit: e.profit, transactions: e.transactions }));

  // Products, every product listed even with nothing sold.
  const byProduct = new Map<string, TopProduct>(products.map((p) => [p.id, { product_id: p.id, product_name: p.name, total_qty: 0, total_revenue: 0, total_profit: 0 }]));
  for (const i of saleItems) {
    const pid = i.product?.id;
    if (!pid) continue;
    const e = byProduct.get(pid) ?? { product_id: pid, product_name: i.product?.name ?? "Unknown", total_qty: 0, total_revenue: 0, total_profit: 0 };
    e.total_qty += num(i.quantity);
    e.total_revenue += num(i.total_price);
    e.total_profit += (num(i.unit_price) - itemCost(i)) * num(i.quantity);
    byProduct.set(pid, e);
  }
  const allProducts = [...byProduct.values()];
  const topProducts = allProducts
    .filter((p) => p.total_qty > 0 || p.total_revenue > 0)
    .sort((a, b) => b.total_qty - a.total_qty || b.total_revenue - a.total_revenue)
    .slice(0, 5);

  const byCategory = new Map<string, number>();
  for (const e of expenses) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + num(e.amount));
  const expenseBreakdown = [...byCategory.entries()]
    .map(([category, total]) => ({ category, total, percentage: totalExpenses > 0 ? (total / totalExpenses) * 100 : 0 }))
    .sort((a, b) => b.total - a.total);

  return {
    summary: {
      total_revenue: totalRevenue,
      gross_profit: grossProfit,
      net_profit: netProfit,
      total_expenses: totalExpenses,
      total_discounts: totalDiscounts,
      total_transactions: transactions,
      avg_transaction_value: transactions > 0 ? totalRevenue / transactions : 0,
      prev_revenue: prevRevenue,
      revenue_growth: prevRevenue === 0 ? 0 : ((totalRevenue - prevRevenue) / prevRevenue) * 100,
      historical_stock_items: stock.items,
      historical_stock_value: stock.sellingValue,
      historical_stock_cost_value: stock.costValue,
      historical_stock_missing_cost: stock.missingCost,
    },
    salesTrend,
    allProducts,
    topProducts,
    expenseBreakdown,
  };
}

/** Reads ?range= so the products page and this one show the same period. */
export function useRange(): [DateRange, (r: DateRange) => void] {
  const [range, setRange] = useState<DateRange>("7days");
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("range");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (r && (rangeOptions().some((o) => o.key === r) || customDays(r))) setRange(r);
  }, []);
  const change = (r: DateRange) => {
    setRange(r);
    window.history.replaceState(null, "", `?range=${r}`);
  };
  return [range, change];
}
