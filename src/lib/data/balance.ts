"use client";

// A day's balance, read as the phone's Daily Balance screen does
// (lib/dailyBalance.ts getDailyBalanceSnapshot): the branch's sales and debt
// payments made that day, expenses dated that day, and the saved summary if
// the day was closed. The figures come from the same calculation as the phone.
import { db } from "@/lib/client/db";
import { buildSnapshotFromRows, type DailyBalanceSnapshot } from "@/lib/shared/dailyBalance";
import type { CustomerDebt, DailySummary, Expense, Product } from "@/lib/shared/types";

const PAGE = 1000;
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as T[];
    rows.push(...chunk);
    if (chunk.length < PAGE) return rows;
  }
}

/** Start and end of a local day ('yyyy-mm-dd'), as ISO times. */
function dayBounds(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}

export async function fetchDayBalance(businessId: string, branchId: string, date: string, includeCosts: boolean, products: Product[]): Promise<DailyBalanceSnapshot> {
  const { start, end } = dayBounds(date);
  type Row = Record<string, unknown> & { id: string };
  const [sales, repayments, expenses, summary] = await Promise.all([
    allPages<Row>((from, to) =>
      db()
        .from("sales")
        .select("*, customer:customers(name)")
        .eq("business_id", businessId)
        .eq("branch_id", branchId)
        .gte("created_at", start)
        .lte("created_at", end)
        .order("created_at")
        .range(from, to),
    ),
    allPages<Row>((from, to) =>
      db()
        .from("debt_repayments")
        .select("*, debt:customer_debts!inner(customer_name, business_id, branch_id)")
        .eq("debt.business_id", businessId)
        .eq("debt.branch_id", branchId)
        .gte("created_at", start)
        .lte("created_at", end)
        .order("created_at")
        .range(from, to),
    ),
    // Staff may not be allowed to read expenses; then there are none to count, as on the phone.
    db().from("expenses").select("*").eq("business_id", businessId).eq("branch_id", branchId).eq("expense_date", date).order("created_at"),
    db()
      .from(includeCosts ? "daily_summaries" : "staff_daily_summaries")
      .select("*")
      .eq("business_id", businessId)
      .eq("branch_id", branchId)
      .eq("summary_date", date)
      .maybeSingle(),
  ]);
  if (summary.error && (summary.error as { code?: string }).code !== "42501") throw summary.error;

  // Sale lines for cost of goods sold, only for roles that see costs.
  let saleItems: Row[] = [];
  if (includeCosts && sales.length > 0) {
    const ids = sales.map((s) => s.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await db().from("sale_items").select("*").in("sale_id", ids.slice(i, i + 100));
      if (error) throw error;
      saleItems.push(...((data ?? []) as Row[]));
    }
  } else saleItems = [];

  // Debts named on each payment, so the payment is placed in this branch.
  const debts = repayments
    .map((r) => {
      const d = (Array.isArray(r.debt) ? r.debt[0] : r.debt) as Partial<CustomerDebt> | undefined;
      return d ? ({ ...d, id: r.debt_id } as CustomerDebt) : null;
    })
    .filter(Boolean) as CustomerDebt[];

  return buildSnapshotFromRows({
    businessId,
    branchId,
    targetDate: date,
    sales,
    expenses: (expenses.error ? [] : (expenses.data ?? [])) as Expense[],
    repayments,
    saleItems,
    existingSummary: (summary.data as DailySummary | null) ?? null,
    debts,
    products: includeCosts ? products : [],
  });
}
