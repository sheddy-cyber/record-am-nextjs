"use client";

// Records still waiting on this device, laid over what the server last
// returned, so screens are right while offline: stock goes down as you sell,
// today's totals include unsynced sales, new debts and expenses show up.
// Only "pending" records count (a record the server refused is not applied).
// A record leaves the outbox before screens reload, so it's never counted
// both from the server and from the device.
import type { CustomerDebt, Expense, Product, RevenueActivity } from "@/lib/shared/types";
import type { OutboxItem } from "./outbox";
import type { Dashboard } from "./queries";

export type ShownActivity = RevenueActivity & { pending?: boolean };
export type ShownDebt = CustomerDebt & { pending?: boolean };
export type ShownExpense = Expense & { pending?: boolean };

const round = (n: number) => Number(Number(n).toFixed(2));
const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

export const pendingIn = (items: OutboxItem[], businessId: string, branchId?: string) =>
  items.filter((i) => i.status === "pending" && i.businessId === businessId && (!branchId || i.branchId === branchId));

/** Products with offline additions, price changes and stock movements applied. */
export function overlayProducts(products: Product[], items: OutboxItem[], branchId: string, includeCosts: boolean): Product[] {
  if (items.length === 0) return products;
  // Copies all the way down: the server data is shared and must never change here.
  const byId = new Map(products.map((p) => [p.id, { ...p, inventory: (p.inventory ?? []).map((r) => ({ ...r })) }]));
  for (const item of items) {
    for (const step of item.steps) {
      if (step.op === "insert" && step.table === "products") {
        const row = step.row as unknown as Product;
        if (!byId.has(row.id)) byId.set(row.id, { ...row, cost_price: includeCosts ? row.cost_price : 0, inventory: [] });
      } else if (step.op === "stock") {
        const p = byId.get(String(step.product_id));
        if (!p) continue;
        const inv = p.inventory!;
        const at = String(step.branch_id);
        const row = inv.find((r) => r.branch_id === at);
        const next = round(Math.max(0, Number(row?.quantity ?? 0) + Number(step.delta)));
        if (row) row.quantity = next;
        else inv.push({ id: `pending-${p.id}-${at}`, product_id: p.id, branch_id: at, quantity: next, last_updated: item.createdAt });
      } else if (step.op === "product_prices") {
        const p = byId.get(String(step.id));
        if (!p) continue;
        if (includeCosts && step.cost_price != null) p.cost_price = Number(step.cost_price);
        if (step.selling_price != null) p.selling_price = Number(step.selling_price);
      }
    }
  }
  void branchId;
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Pending sales and payments within a period, newest first, ahead of the server's list. */
export function overlayActivities(list: RevenueActivity[], items: OutboxItem[], from?: Date, to?: Date): ShownActivity[] {
  const pending: ShownActivity[] = items
    .map((i) => i.meta?.activity)
    .filter((a): a is RevenueActivity => Boolean(a))
    .filter((a) => (!from || new Date(a.created_at) >= from) && (!to || new Date(a.created_at) <= to))
    .map((a) => ({ ...a, pending: true }));
  if (pending.length === 0) return list;
  return [...pending, ...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/** Today's figures with unsynced records added. */
export function overlayDashboard(d: Dashboard, items: OutboxItem[], includeCosts: boolean): Dashboard {
  if (items.length === 0) return d;
  let sales = d.todaySales;
  let count = d.todaySalesCount;
  let profit = d.todayProfit;
  let expenses = d.todayExpenses;
  let owed = d.outstandingDebts;
  for (const item of items) {
    const m = item.meta;
    if (!m) continue;
    if (m.activity && isToday(m.activity.created_at)) {
      sales += Number(m.activity.amount_paid ?? 0);
      count += 1;
      if (includeCosts && profit !== null && m.activity.kind === "sale") profit += Number(m.profit ?? 0);
    }
    if (m.expense && isToday(m.expense.created_at)) expenses += Number(m.expense.amount ?? 0);
    if (m.newDebt) owed += Number(m.newDebt.balance ?? 0);
    if (m.payment) owed -= Number(m.payment.amount ?? 0);
  }
  return {
    ...d,
    todaySales: round(sales),
    todaySalesCount: count,
    todayProfit: profit === null ? null : round(profit),
    todayExpenses: round(expenses),
    outstandingDebts: round(Math.max(0, owed)),
    recent: overlayActivities(d.recent, items).slice(0, 5),
  };
}

/** Open debts with unsynced new debts added and unsynced payments taken off. */
export function overlayDebts(debts: CustomerDebt[], items: OutboxItem[]): ShownDebt[] {
  if (items.length === 0) return debts;
  const list: ShownDebt[] = debts.map((d) => ({ ...d }));
  for (const item of items) {
    const m = item.meta;
    if (m?.newDebt && !list.some((d) => d.id === m.newDebt!.id)) list.unshift({ ...m.newDebt, pending: true });
    if (m?.payment) {
      const d = list.find((x) => x.id === m.payment!.debtId);
      if (d) {
        d.amount_paid = round(Number(d.amount_paid) + m.payment.amount);
        d.balance = round(Math.max(0, Number(d.balance) - m.payment.amount));
        d.status = d.balance <= 0 ? "settled" : "partial";
        d.pending = true;
      }
    }
  }
  return list.filter((d) => d.status !== "settled");
}

/** Expenses in a date range (yyyy-mm-dd) with unsynced ones added. */
export function overlayExpenses(expenses: Expense[], items: OutboxItem[], fromDate: string, toDate: string): ShownExpense[] {
  const pending: ShownExpense[] = items
    .map((i) => i.meta?.expense)
    .filter((e): e is Expense => Boolean(e) && e!.expense_date >= fromDate && e!.expense_date <= toDate)
    .map((e) => ({ ...e, pending: true }));
  if (pending.length === 0) return expenses;
  return [...pending, ...expenses].sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at));
}
