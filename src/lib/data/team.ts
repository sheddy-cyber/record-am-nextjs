"use client";

// Team and branch figures, read as the phone does (store/businessStore.ts
// fetchTeamMembers, lib/teamStats.ts, lib/branchStats.ts).
import { db } from "@/lib/client/db";
import { isDebtSettlementSale } from "@/lib/shared/records";
import type { Branch, UserRole } from "@/lib/shared/types";

export interface TeamMember {
  id: string;
  user_id: string;
  business_id: string;
  branch_id: string | null;
  role: UserRole;
  staff_id: string | null;
  joined_at: string | null;
  full_name: string;
  email: string;
  phone: string;
  branch_name: string | null;
}

export async function fetchTeam(businessId: string): Promise<TeamMember[]> {
  const { data, error } = await db()
    .from("business_members")
    .select("id, user_id, business_id, branch_id, role, staff_id, joined_at, user_profiles(full_name, email, phone), branches(name)")
    .eq("business_id", businessId)
    .eq("is_active", true)
    .order("joined_at", { ascending: true });
  if (error) throw error;
  type Row = Omit<TeamMember, "full_name" | "email" | "phone" | "branch_name"> & {
    user_profiles: { full_name?: string; email?: string; phone?: string } | null;
    branches: { name?: string } | null;
  };
  return ((data ?? []) as unknown as Row[])
    .map(({ user_profiles, branches, ...m }) => ({
      ...m,
      full_name: user_profiles?.full_name || "Unnamed staff",
      email: user_profiles?.email ?? "",
      phone: user_profiles?.phone ?? "",
      branch_name: branches?.name ?? null,
    }))
    .sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : 0));
}

// ─── Staff figures (lib/teamStats.ts) ───────────────────────────────────────

export type StaffPeriod = "all" | "month" | "today";
export interface StaffStats {
  salesWorth: number;
  salesCount: number;
  paidAmount: number;
  owedAmount: number;
  purchasesWorth: number;
  purchasesCount: number;
  expensesAmount: number;
  expensesCount: number;
  lastActiveAt?: string;
}
export interface TeamOverview {
  totalSalesWorth: number;
  totalSalesCount: number;
  totalPurchasesWorth: number;
  totalPurchasesCount: number;
  totalExpensesAmount: number;
  topSellerUserId?: string;
  topSellerWorth: number;
}
export const emptyStats = (): StaffStats => ({ salesWorth: 0, salesCount: 0, paidAmount: 0, owedAmount: 0, purchasesWorth: 0, purchasesCount: 0, expensesAmount: 0, expensesCount: 0 });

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

function bounds(period: StaffPeriod) {
  const now = new Date();
  if (period === "today") return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate()), to: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999) };
  if (period === "month") return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999) };
  return {};
}

export async function fetchTeamStats(businessId: string, period: StaffPeriod, branchId?: string) {
  const { from, to } = bounds(period);
  const q = (table: string, cols: string) => (a: number, b: number) => {
    let query = db().from(table).select(cols).eq("business_id", businessId);
    if (branchId) query = query.eq("branch_id", branchId);
    if (from && to) query = query.gte("created_at", from.toISOString()).lte("created_at", to.toISOString());
    return query.order("id").range(a, b);
  };
  type Sale = { sold_by?: string; total_amount: number; amount_paid: number; amount_owed: number; created_at: string };
  type Pur = { recorded_by?: string; total_amount: number; created_at: string };
  type Exp = { recorded_by?: string; amount: number; created_at: string };
  const [sales, purchases, expenses] = await Promise.all([
    allPages<Sale>(q("sales", "id, sold_by, total_amount, amount_paid, amount_owed, created_at")),
    allPages<Pur>(q("purchases", "id, recorded_by, total_amount, created_at")),
    allPages<Exp>(q("expenses", "id, recorded_by, amount, created_at")),
  ]);
  const stats: Record<string, StaffStats> = {};
  const of = (uid: string) => (stats[uid] ??= emptyStats());
  const touch = (s: StaffStats, at: string) => {
    if (at && (!s.lastActiveAt || at > s.lastActiveAt)) s.lastActiveAt = at;
  };
  const overview: TeamOverview = { totalSalesWorth: 0, totalSalesCount: 0, totalPurchasesWorth: 0, totalPurchasesCount: 0, totalExpensesAmount: 0, topSellerWorth: 0 };
  for (const s of sales) {
    overview.totalSalesWorth += Number(s.total_amount) || 0;
    overview.totalSalesCount += 1;
    if (!s.sold_by) continue;
    const m = of(s.sold_by);
    m.salesWorth += Number(s.total_amount) || 0;
    m.salesCount += 1;
    m.paidAmount += Number(s.amount_paid) || 0;
    m.owedAmount += Number(s.amount_owed) || 0;
    touch(m, s.created_at);
  }
  for (const p of purchases) {
    overview.totalPurchasesWorth += Number(p.total_amount) || 0;
    overview.totalPurchasesCount += 1;
    if (!p.recorded_by) continue;
    const m = of(p.recorded_by);
    m.purchasesWorth += Number(p.total_amount) || 0;
    m.purchasesCount += 1;
    touch(m, p.created_at);
  }
  for (const e of expenses) {
    overview.totalExpensesAmount += Number(e.amount) || 0;
    if (!e.recorded_by) continue;
    const m = of(e.recorded_by);
    m.expensesAmount += Number(e.amount) || 0;
    m.expensesCount += 1;
    touch(m, e.created_at);
  }
  for (const [uid, s] of Object.entries(stats)) {
    if (s.salesWorth > overview.topSellerWorth) {
      overview.topSellerWorth = s.salesWorth;
      overview.topSellerUserId = uid;
    }
  }
  return { stats, overview };
}

// ─── Branches (lib/branchStats.ts) ──────────────────────────────────────────

/** Every branch of the business, closed ones included (owners manage them). */
export async function fetchAllBranches(businessId: string): Promise<Branch[]> {
  const { data, error } = await db().from("branches").select("*").eq("business_id", businessId).order("is_main", { ascending: false }).order("created_at");
  if (error) throw error;
  return (data ?? []) as Branch[];
}

export interface BranchToday {
  revenue: number;
  count: number;
  staff: number;
}

/** Today's money in, number of sales and staff for every branch at once. */
export async function fetchBranchToday(businessId: string, branchIds: string[]): Promise<Record<string, BranchToday>> {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
  const [sales, repayments, members] = await Promise.all([
    allPages<{ branch_id: string; amount_paid: number; notes?: string }>((a, b) =>
      db().from("sales").select("id, branch_id, amount_paid, notes").eq("business_id", businessId).gte("created_at", start).lte("created_at", end).order("id").range(a, b),
    ),
    allPages<{ amount: number; debt: { branch_id?: string } | { branch_id?: string }[] | null }>((a, b) =>
      db()
        .from("debt_repayments")
        .select("id, amount, debt:customer_debts!inner(business_id, branch_id)")
        .eq("debt.business_id", businessId)
        .gte("created_at", start)
        .lte("created_at", end)
        .order("id")
        .range(a, b),
    ),
    db().from("business_members").select("branch_id").eq("business_id", businessId).eq("is_active", true),
  ]);
  const out: Record<string, BranchToday> = {};
  for (const id of branchIds) out[id] = { revenue: 0, count: 0, staff: 0 };
  for (const s of sales) {
    const row = out[s.branch_id];
    if (!row || isDebtSettlementSale(s.notes)) continue;
    row.revenue += Number(s.amount_paid) || 0;
    row.count += 1;
  }
  for (const r of repayments) {
    const d = Array.isArray(r.debt) ? r.debt[0] : r.debt;
    const row = d?.branch_id ? out[d.branch_id] : undefined;
    if (!row) continue;
    row.revenue += Number(r.amount) || 0;
    row.count += 1;
  }
  for (const m of (members.data ?? []) as { branch_id: string | null }[]) {
    const row = m.branch_id ? out[m.branch_id] : undefined;
    if (row) row.staff += 1;
  }
  return out;
}

/** Units in stock per branch (physical products only). */
export async function fetchUnitsByBranch(businessId: string): Promise<Record<string, number>> {
  const rows = await allPages<{ branch_id: string; quantity: number; product: { is_service?: boolean; business_id?: string } | null }>((a, b) =>
    db().from("inventory").select("id, branch_id, quantity, product:products!inner(is_service, business_id, is_active)").eq("product.business_id", businessId).eq("product.is_active", true).order("id").range(a, b),
  );
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.product?.is_service) continue;
    out[r.branch_id] = (out[r.branch_id] ?? 0) + Math.max(0, Number(r.quantity) || 0);
  }
  return out;
}

/** "Ada Okafor" → "AO", as the phone's avatars. */
export const initialsOf = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("") || "S";
