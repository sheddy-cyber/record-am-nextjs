"use client";

// The outbox: every record is written to this device first, then sent.
// It leaves the device only when the server has applied it (or already had
// it: each batch id is applied once on the server), so a lost connection,
// a closed tab or a crash never loses a record and a retry never counts one
// twice. Batches are sent oldest first, one at a time, so a product added
// offline reaches the server before the sales that use it.
import { useSyncExternalStore } from "react";
import { AUTH_LOST_EVENT, db } from "@/lib/client/db";
import { idbAll, idbDelete, idbPut, storageAvailable } from "@/lib/client/idb";
import { announceDataChanged } from "./useLoader";
import type { Batch } from "./save";

export interface OutboxItem extends Batch {
  userId: string;
  businessId: string;
  branchId: string;
  status: "pending" | "failed";
  attempts: number;
  lastError?: string;
  lastTriedAt?: string;
}

export const outboxDbName = (userId: string) => `record-am-outbox-${userId}`;

/** The server refused a record; the message is already written for the person. */
export class RecordRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecordRefused";
  }
}
/** Fired when a record was kept on this device to sync later (detail: its summary). */
export const SAVED_OFFLINE_EVENT = "ra:saved-offline";

// ─── Shared snapshot for screens ────────────────────────────────────────────
type Snapshot = { userId: string | null; items: OutboxItem[]; syncing: boolean; lastSyncedAt: string | null };
let snap: Snapshot = { userId: null, items: [], syncing: false, lastSyncedAt: null };
const listeners = new Set<() => void>();
const emit = (patch: Partial<Snapshot>) => {
  snap = { ...snap, ...patch };
  for (const l of listeners) l();
};
const EMPTY: Snapshot = { userId: null, items: [], syncing: false, lastSyncedAt: null };

/** What's in the outbox right now (outside React). */
export const outboxItems = () => snap.items;

export function useOutbox(): Snapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
    () => EMPTY,
  );
}

let channel: BroadcastChannel | null = null;
function tellOtherTabs() {
  try {
    channel ??= new BroadcastChannel("record-am-outbox");
    channel.postMessage({ type: "changed" });
  } catch {
    /* single tab */
  }
}

async function refresh(userId: string) {
  const items = (await idbAll<OutboxItem>(outboxDbName(userId))).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  emit({ userId, items });
  return items;
}

// ─── Sending ────────────────────────────────────────────────────────────────
type SendResult = "done" | "retry" | "auth" | { failed: string };

async function send(item: Batch): Promise<SendResult> {
  let res;
  try {
    // A stalled connection must not hold up every later sync. If the server
    // did apply it, sending it again is harmless (it answers "duplicate").
    res = await db()
      .rpc("web_apply_batch", { p_batch_id: item.id, p_kind: item.kind, p_steps: item.steps })
      .abortSignal(AbortSignal.timeout(20_000));
  } catch {
    return "retry";
  }
  if (!res.error) return "done"; // "applied" or "duplicate": either way the server has it
  const status = res.status ?? 0;
  const code = String((res.error as { code?: string }).code ?? "");
  const message = String(res.error.message ?? "");
  if (status === 401 || code === "signed_out" || code.startsWith("access_")) return "auth";
  // Refusals from the database are final, whatever the status (PostgREST sends
  // "not found" raised in a function as 500): sending again won't change them.
  if (/^(P0001|P0002|22[0-9A-Z]{3}|23[0-9A-Z]{3}|42501)$/.test(code)) return { failed: describe(code, message, item.kind) };
  if (status === 0 || status >= 500 || /fetch|network|timeout/i.test(message)) return "retry";
  return { failed: describe(code, message, item.kind) };
}

/** Why the server refused a record, in plain words. */
function describe(code: string, message: string, kind: string): string {
  const refused = code === "42501" || /row-level security|permission/i.test(message);
  // Goods bought: the server's own sentences ("Only the owner or a manager…", "That product was not found…").
  if (/^(purchase|day_|product_|member_|ownership_|branch_|stock_transfer|business_|profile_|debt_forgive|request_|payment_account_|expense_update)/.test(kind) && (code === "42501" || code === "P0001" || code === "P0002") && message && !/row-level security|permission denied/i.test(message)) return message;
  // Removing a debt, changing or removing an expense: the server says why it can't.
  if ((kind === "debt_delete" || kind === "expense_delete" || kind === "expense_update") && (code === "42501" || code === "22023") && message && !/row-level security|permission denied/i.test(message)) return message;
  if (kind.startsWith("purchase") && code === "P0002") return "Something in this goods record was deleted on another device.";
  if (kind === "repayment" && (refused || code === "P0002" || code === "23503"))
    return "The debt this payment was for was deleted on another device, or your role no longer lets you record payments.";
  if (refused)
    return "Your account couldn't save this. Something it refers to may have been deleted on another device, or your role or branch has changed.";
  if (code === "23503") return "Something this record refers to (a product, customer or debt) was deleted on another device.";
  if (code === "P0002") return kind === "sale_edit" ? "This sale was deleted on another device, so the changes couldn't be saved." : "The debt this payment was for no longer exists.";
  if (code === "22023" && message) return message.endsWith(".") ? message : `${message}.`;
  // Duplicate names come with the phone's own wording ("You already have a customer called …").
  if (code === "23505") return /already/i.test(message) && !/duplicate key/i.test(message) ? message : "A record with the same details already exists.";
  if (code === "22023" || code === "22P02") return "Some details in this record weren't valid.";
  return "The server couldn't save this record.";
}

let running: Promise<void> | null = null;
let followUp: Promise<void> | null = null;

/**
 * Sends everything waiting, oldest first. Safe to call often: a call made
 * while a sync is running gets one more pass after it, so a record saved or
 * retried mid-sync is never left for the next timer.
 */
export function syncOutbox(userId: string): Promise<void> {
  if (!storageAvailable()) return Promise.resolve();
  if (running) {
    followUp ??= running.then(() => {
      followUp = null;
      return syncOutbox(userId);
    });
    return followUp;
  }
  const run = async () => {
    emit({ syncing: true });
    let changed = false;
    try {
      const items = (await refresh(userId)).filter((i) => i.status === "pending");
      for (const item of items) {
        const result = await send(item);
        if (result === "done") {
          // Remove first, then tell screens to reload: never counted twice.
          await idbDelete(outboxDbName(userId), item.id);
          changed = true;
          continue;
        }
        const tried = { ...item, attempts: item.attempts + 1, lastTriedAt: new Date().toISOString() };
        if (result === "retry") {
          await idbPut(outboxDbName(userId), item.id, { ...tried, lastError: "Waiting for a connection" });
          break; // offline or server busy: try again later, in order
        }
        if (result === "auth") {
          window.dispatchEvent(new CustomEvent(AUTH_LOST_EVENT, { detail: "sync" }));
          break;
        }
        await idbPut(outboxDbName(userId), item.id, { ...tried, status: "failed", lastError: result.failed });
        changed = true;
      }
    } finally {
      await refresh(userId).catch(() => undefined);
      emit({ syncing: false, lastSyncedAt: new Date().toISOString() });
      if (changed) {
        announceDataChanged();
        tellOtherTabs();
      }
    }
  };
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  const job: Promise<void> = locks ? locks.request(`record-am-sync-${userId}`, run).then(() => undefined) : run();
  const current = job.finally(() => {
    running = null;
  });
  running = current;
  return current;
}

/**
 * Saves a record: on this device first, then to the server if it can be
 * reached. "synced" = the server has it; "queued" = kept on this device and
 * sent automatically later. A record the server refuses straight away is
 * removed again and the error thrown, so the person can correct it.
 */
export async function saveRecord(
  batch: Batch,
  ctx: { userId: string; businessId: string; branchId: string },
): Promise<"synced" | "queued"> {
  if (!storageAvailable()) {
    const result = await send(batch);
    if (result === "done") {
      announceDataChanged();
      return "synced";
    }
    throw new RecordRefused(result === "retry" ? "You're offline, and this browser can't keep records offline." : typeof result === "object" ? result.failed : "Please sign in again.");
  }
  const item: OutboxItem = { ...batch, ...ctx, status: "pending", attempts: 0 };
  await idbPut(outboxDbName(ctx.userId), batch.id, item);
  await refresh(ctx.userId);
  tellOtherTabs();
  announceDataChanged(); // screens show it straight away (pending)
  // Wait a little for the server; on a slow connection the record stays queued
  // and the person can carry on (it shows under Sync if it's refused later).
  await Promise.race([syncOutbox(ctx.userId), new Promise((r) => setTimeout(r, 6000))]);
  const after = snap.items.find((i) => i.id === batch.id);
  if (!after) return "synced";
  if (after.status === "failed") {
    await idbDelete(outboxDbName(ctx.userId), batch.id);
    await refresh(ctx.userId);
    announceDataChanged();
    throw new RecordRefused(after.lastError ?? "The server couldn't save this record.");
  }
  window.dispatchEvent(new CustomEvent(SAVED_OFFLINE_EVENT, { detail: batch.summary }));
  return "queued";
}

export async function retryItem(userId: string, id: string) {
  const item = snap.items.find((i) => i.id === id);
  if (!item) return;
  await idbPut(outboxDbName(userId), id, { ...item, status: "pending", lastError: undefined });
  await refresh(userId);
  await syncOutbox(userId);
}

export async function discardItem(userId: string, id: string) {
  await idbDelete(outboxDbName(userId), id);
  await refresh(userId);
  announceDataChanged();
  tellOtherTabs();
}

/**
 * Starts automatic syncing for this account: now, when the connection comes
 * back, when the app is shown again, when another tab saves, and every 20
 * seconds while something is waiting. Returns a stop function.
 */
export function startAutoSync(userId: string): () => void {
  if (!storageAvailable()) return () => undefined;
  void refresh(userId).then(() => syncOutbox(userId));
  const kick = () => void syncOutbox(userId);
  const onVisible = () => document.visibilityState === "visible" && kick();
  window.addEventListener("online", kick);
  document.addEventListener("visibilitychange", onVisible);
  const timer = setInterval(() => {
    if (snap.items.some((i) => i.status === "pending")) kick();
  }, 20_000);
  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel("record-am-outbox");
    bc.onmessage = () => void refresh(userId).then(() => announceDataChanged());
  } catch {
    /* single tab */
  }
  return () => {
    window.removeEventListener("online", kick);
    document.removeEventListener("visibilitychange", onVisible);
    clearInterval(timer);
    bc?.close();
  };
}

/** Records still on this device for an account (used before sign-out). */
export async function waitingCount(userId: string): Promise<number> {
  if (!storageAvailable()) return 0;
  return (await idbAll<OutboxItem>(outboxDbName(userId))).length;
}
