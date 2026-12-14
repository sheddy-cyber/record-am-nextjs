"use client";

// Bank accounts and POS terminals the business is paid into, ported from the
// phone's store/paymentAccountStore.ts. Chosen when a customer pays by
// transfer or POS; managed in Business Settings.
import { db } from "@/lib/client/db";
import type { PaymentAccount, PaymentAccountChannel } from "@/lib/shared/types";
import type { OutboxItem } from "./outbox";
import { newId, type Batch } from "./save";

export async function fetchPaymentAccounts(businessId: string): Promise<PaymentAccount[]> {
  const { data, error } = await db().from("payment_accounts").select("*").eq("business_id", businessId).eq("is_active", true).order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PaymentAccount[];
}

const batch = (kind: string, steps: Batch["steps"], summary: string): Batch => ({ id: newId(), kind, steps, summary, createdAt: new Date().toISOString() });

export function buildPaymentAccountSave(input: { businessId: string; name: string; accountNumber?: string; channel: PaymentAccountChannel }): Batch & { account: PaymentAccount } {
  const now = new Date().toISOString();
  const account: PaymentAccount = {
    id: newId(),
    business_id: input.businessId,
    name: input.name.trim(),
    account_number: input.accountNumber?.trim() || undefined,
    channel: input.channel,
    is_active: true,
    created_at: now,
    updated_at: now,
  };
  const b = batch("payment_account_save", [{ op: "insert", table: "payment_accounts", row: { ...account } }], `${account.name} saved`);
  b.meta = { account: { row: account } };
  return { ...b, account };
}

/** Removed from the list; payments already recorded with it keep its name. */
export function buildPaymentAccountRemove(account: PaymentAccount): Batch {
  const b = batch("payment_account_remove", [{ op: "payment_account_remove", id: account.id }], `${account.name} removed`);
  b.meta = { account: { row: account, removed: true } };
  return b;
}

export function overlayPaymentAccounts(list: PaymentAccount[], items: OutboxItem[]): PaymentAccount[] {
  const byId = new Map(list.map((a) => [a.id, a]));
  for (const i of items) {
    const a = i.meta?.account;
    if (!a) continue;
    if (a.removed) byId.delete(a.row.id);
    else byId.set(a.row.id, a.row);
  }
  return [...byId.values()].sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
}

/** Accounts that take this method: POS terminals for POS, bank accounts for transfers. */
export const accountsFor = (accounts: PaymentAccount[], method: string) =>
  method === "pos" ? accounts.filter((a) => a.channel === "pos" || a.channel === "both") : accounts.filter((a) => a.channel === "transfer" || a.channel === "both");

export const accountLabel = (a: PaymentAccount) => (a.account_number ? `${a.name} (${a.account_number})` : a.name);
