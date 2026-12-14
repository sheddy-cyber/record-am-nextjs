"use client";

// In-app notifications, kept on this device per account, as the phone keeps
// them (store/notificationStore.ts). The checks below are the phone's
// (lib/notifications.ts): low and out-of-stock alerts, overdue debts and the
// evening "close your books" reminder.
import { useSyncExternalStore } from "react";
import { db } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { describeStockBaseline, planStockAlerts, type StockAlertMap, type StockAlertProduct } from "@/lib/shared/stockAlerts";
import { getAppSettings, getTimeParts } from "./appSettings";

export type NotificationType = "mismatch" | "low_stock" | "debt_reminder" | "daily_summary" | "system";

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  type: NotificationType;
  read: boolean;
  createdAt: string;
  data?: Record<string, unknown>;
  /** Where tapping it goes. */
  href?: string;
}

const storageKey = (userId: string) => `record-am:notifications:${userId}:v2`;
const EMPTY: InAppNotification[] = [];
let activeUser: string | null = null;
let list: InAppNotification[] = EMPTY;
const listeners = new Set<() => void>();

function load(userId: string) {
  if (activeUser === userId) return;
  activeUser = userId;
  try {
    const raw = localStorage.getItem(storageKey(userId));
    list = raw ? (JSON.parse(raw) as InAppNotification[]) : [];
  } catch {
    list = [];
  }
}

function commit(next: InAppNotification[]) {
  list = next;
  if (activeUser) {
    try {
      localStorage.setItem(storageKey(activeUser), JSON.stringify(next.slice(0, 200)));
    } catch {
      /* kept for this visit */
    }
  }
  for (const l of listeners) l();
}

/** Point the store at the signed-in account (the app shell calls this). */
export function useNotifications(userId: string): InAppNotification[] {
  load(userId);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      // Another tab changed them.
      const onStorage = (e: StorageEvent) => {
        if (e.key === storageKey(userId)) {
          activeUser = null;
          load(userId);
          l();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
    () => list,
    () => EMPTY,
  );
}

export function addNotification(userId: string, item: Omit<InAppNotification, "id" | "read" | "createdAt"> & { read?: boolean }) {
  load(userId);
  // The same message within a minute is a duplicate.
  if (list.some((n) => n.title === item.title && n.body === item.body && Date.now() - new Date(n.createdAt).getTime() < 60_000)) return;
  commit([{ ...item, id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, read: Boolean(item.read), createdAt: new Date().toISOString() }, ...list]);
}

export function markAsRead(userId: string, id: string) {
  load(userId);
  if (!list.some((n) => n.id === id && !n.read)) return;
  commit(list.map((n) => (n.id === id ? { ...n, read: true } : n)));
}

export function markMatchingAsRead(userId: string, match: (n: InAppNotification) => boolean) {
  load(userId);
  if (!list.some((n) => !n.read && match(n))) return;
  commit(list.map((n) => (!n.read && match(n) ? { ...n, read: true } : n)));
}

export function markAllAsRead(userId: string) {
  markMatchingAsRead(userId, () => true);
}

export function deleteNotification(userId: string, id: string) {
  load(userId);
  commit(list.filter((n) => n.id !== id));
}

export function clearAll(userId: string) {
  load(userId);
  commit([]);
}

// ─── Checks ──────────────────────────────────────────────────────────────────

const INVENTORY = "/app/stock";

function lowStockNotification(userId: string, name: string, stock: number, unit: string, productId: string) {
  const out = stock <= 0;
  addNotification(userId, {
    title: out ? "Out of Stock Alert" : "Low Stock Alert",
    body: out ? `${name} is now out of stock (0 ${unit}).` : `${name} is running low — only ${stock} ${unit}(s) left.`,
    type: "low_stock",
    href: INVENTORY,
    data: { product: name, productId, currentStock: stock },
  });
}

/** Alerts for products that ran low or out since the last check on this device (first check: one summary). */
export function checkLowStock(userId: string, businessId: string, branchId: string, branchName: string | undefined, products: StockAlertProduct[]) {
  const key = `record-am:last-low-stock-alert:${businessId}:${branchId}`;
  let map: StockAlertMap | null = null;
  try {
    const raw = localStorage.getItem(key);
    if (raw) map = JSON.parse(raw) as StockAlertMap;
  } catch {
    map = null;
  }
  const tracked = products.filter((p) => p.is_active !== false && !p.is_service);
  if (tracked.length === 0) return;
  const plan = planStockAlerts(tracked, branchId, map);
  for (const { product, quantity } of plan.alerts) lowStockNotification(userId, product.name, quantity, product.unit, product.id);
  for (const product of plan.restocked) {
    const name = product.name.trim().toLowerCase();
    markMatchingAsRead(
      userId,
      (n) => n.type === "low_stock" && (n.data?.productId === product.id || (typeof n.data?.product === "string" && n.data.product.trim().toLowerCase() === name) || n.body.toLowerCase().includes(name)),
    );
  }
  if (plan.changed) {
    try {
      localStorage.setItem(key, JSON.stringify(plan.nextMap));
    } catch {
      /* ignore */
    }
  }
  if (plan.baseline) {
    const summary = describeStockBaseline(plan.baseline, branchName);
    if (summary) addNotification(userId, { title: summary.title, body: summary.body, type: "low_stock", href: INVENTORY, data: { summary: true, branchId } });
  }
}

/** Up to five debts past their due date; reminders for debts no longer overdue are marked read. */
export async function checkOverdueDebts(userId: string, businessId: string) {
  const today = new Date().toISOString().split("T")[0];
  const { data, error } = await db()
    .from("customer_debts")
    .select("id, customer_name, customer_id, balance, due_date")
    .eq("business_id", businessId)
    .neq("status", "settled")
    .lt("due_date", today)
    .limit(5);
  if (error || !data) return;
  const debts = data as { id: string; customer_name: string; customer_id?: string; balance: number; due_date: string }[];
  for (const d of debts) {
    const days = Math.floor((Date.now() - new Date(d.due_date).getTime()) / 86_400_000);
    addNotification(userId, {
      title: "Overdue Debt",
      body: `${d.customer_name} owes ${naira(d.balance)} — ${days} day${days !== 1 ? "s" : ""} overdue.`,
      type: "debt_reminder",
      href: "/app/debts",
      data: { customer: d.customer_name, debtId: d.id, customerId: d.customer_id, type: "debt_reminder" },
    });
  }
  const ids = new Set(debts.map((d) => d.id));
  const names = new Set(debts.map((d) => d.customer_name?.trim().toLowerCase()).filter(Boolean));
  markMatchingAsRead(userId, (n) => {
    if (n.type !== "debt_reminder") return false;
    const debtId = n.data?.debtId as string | undefined;
    const name = typeof n.data?.customer === "string" ? n.data.customer.trim().toLowerCase() : undefined;
    return Boolean((debtId && !ids.has(debtId)) || (name && !names.has(name)));
  });
}

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** After the reminder time, once a day: "close your books", unless today is already closed. */
export async function checkDailySummary(userId: string, businessId: string, branchId: string, includeCosts: boolean) {
  const settings = getAppSettings();
  if (!settings.dailySummaryEnabled) return;
  const { hour, minute } = getTimeParts(settings.dailySummaryTime, "20:00");
  const now = new Date();
  const at = new Date(now);
  at.setHours(hour, minute, 0, 0);
  if (now < at) return;
  const day = localDay(now);
  const { data } = await db().from(includeCosts ? "daily_summaries" : "staff_daily_summaries").select("is_closed").eq("business_id", businessId).eq("branch_id", branchId).eq("summary_date", day).maybeSingle();
  const forDay = (n: InAppNotification) => n.type === "daily_summary" && (n.data?.targetDate === day || n.createdAt.slice(0, 10) === day);
  if ((data as { is_closed?: boolean } | null)?.is_closed) {
    markMatchingAsRead(userId, forDay);
    return;
  }
  load(userId);
  if (list.some(forDay)) return;
  addNotification(userId, {
    title: "Daily Summary Ready",
    body: "Time to close your books. Tap to review today's balance.",
    type: "daily_summary",
    href: "/app/balance?close=1",
    data: { type: "daily_summary", targetDate: day },
  });
}

// ─── Automatic day close (the phone's lib/dailyBalanceAutomation.ts) ────────

/**
 * Once the auto-close time has passed, closes the day if nobody balanced it,
 * using the expected cash as the count. An early-morning time (before noon)
 * closes the day before, for shops that trade past midnight.
 */
export async function maybeAutoClose(input: {
  userId: string;
  businessId: string;
  branchId: string;
  loadDay: (date: string) => Promise<{ summary: import("@/lib/shared/types").DailySummary }>;
  close: (summary: import("@/lib/shared/types").DailySummary, notes: string) => Promise<unknown>;
  now?: Date;
}): Promise<"disabled" | "already_processed" | "already_closed" | "closed"> {
  const { getAppSettings: settingsNow, markAutoCloseProcessed } = await import("./appSettings");
  const settings = settingsNow();
  if (!settings.autoCloseEnabled) return "disabled";
  const now = input.now ?? new Date();
  const [hour, minute] = settings.autoCloseTime.split(":").map(Number);
  const at = new Date(now);
  at.setHours(hour, minute, 0, 0);
  const back = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    return d;
  };
  const target = hour < 12 ? (now >= at ? back(1) : back(2)) : now >= at ? now : back(1);
  const day = localDay(target);
  const last = settings.autoCloseLastRunByBranch[input.branchId];
  if (last && last >= day) return "already_processed";
  const snapshot = await input.loadDay(day);
  if (snapshot.summary.is_closed) {
    markAutoCloseProcessed(input.branchId, day);
    return "already_closed";
  }
  const notes =
    snapshot.summary.notes?.trim() ||
    `Automatically closed at ${settings.autoCloseTime} because the day was not balanced manually. Expected cash was used as the actual cash count. Reopen this balance if you need to adjust it.`;
  await input.close(snapshot.summary, notes);
  markAutoCloseProcessed(input.branchId, day);
  markMatchingAsRead(input.userId, (n) => n.type === "daily_summary" && (n.data?.targetDate === day || n.createdAt.slice(0, 10) === day));
  return "closed";
}
