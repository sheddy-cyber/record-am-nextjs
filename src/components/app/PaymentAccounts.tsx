"use client";

import { useState } from "react";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Badge, Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { accountLabel, accountsFor, buildPaymentAccountRemove, buildPaymentAccountSave, fetchPaymentAccounts, overlayPaymentAccounts } from "@/lib/data/paymentAccounts";
import { submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { PaymentAccount, PaymentAccountChannel } from "@/lib/shared/types";
import { useBusiness } from "./Business";
import Sheet from "./Sheet";

export function usePaymentAccounts(): PaymentAccount[] {
  const b = useBusiness();
  const list = useLoader(`payment-accounts:${b.business.id}`, () => fetchPaymentAccounts(b.business.id));
  return overlayPaymentAccounts(list.data ?? [], b.pending);
}

const CHANNELS: { value: PaymentAccountChannel; label: string; icon: IconName; desc: string }[] = [
  { value: "transfer", label: "Transfer Only", icon: "send", desc: "Direct bank transfers" },
  { value: "pos", label: "POS / Card Only", icon: "credit-card", desc: "Card swipe terminals" },
  { value: "both", label: "Both", icon: "repeat", desc: "Accepts transfers & POS" },
];

/** The phone's "Add Bank or POS Account" sheet. */
export function AddAccountSheet({ onClose, onSaved, initialChannel = "both", title = "Add Bank or POS Account" }: { onClose: () => void; onSaved?: (a: PaymentAccount) => void; initialChannel?: PaymentAccountChannel; title?: string }) {
  const b = useBusiness();
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [channel, setChannel] = useState<PaymentAccountChannel>(initialChannel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!name.trim()) return setError("Please enter the name of the bank or POS terminal.");
    setBusy(true);
    setError(null);
    try {
      const batch = buildPaymentAccountSave({ businessId: b.business.id, name, accountNumber: number, channel });
      await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      onSaved?.(batch.account);
      onClose();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "Failed to save account."));
      setBusy(false);
    }
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Save for quick selection during checkout and reconciliation.</p>
      <Field id="pa-name" label="Bank or Terminal Name">
        <TextInput id="pa-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="e.g. GTBank, Moniepoint POS, OPay" />
      </Field>
      <Field id="pa-num" label="Account Number / Terminal ID (Optional)">
        <TextInput id="pa-num" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. 0123456789" />
      </Field>
      <p className="text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">Accepts Payments Via</p>
      <div role="radiogroup" aria-label="Accepts Payments Via" className="flex flex-col gap-2 mb-5">
        {CHANNELS.map((o) => {
          const on = channel === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setChannel(o.value)}
              className={`flex items-center gap-2.5 p-2.5 rounded-[12px] border text-left ${on ? "border-ra-brand bg-ra-brand-tint" : "border-ra-line bg-ra-card hover:bg-ra-wash"}`}
            >
              <span className={`w-8 h-8 rounded-full inline-flex items-center justify-center ${on ? "bg-ra-brand text-white" : "bg-ra-paper-deep text-ra-graphite"}`}>
                <Icon name={o.icon} size={15} />
              </span>
              <span className="flex-1">
                <span className="block text-[14px] font-semibold">{o.label}</span>
                <span className="block text-[12px] text-ra-stone">{o.desc}</span>
              </span>
              {on && <Icon name="check-circle" size={18} className="text-ra-brand-text" />}
            </button>
          );
        })}
      </div>
      {error && <Notice tone="danger" className="mb-4">{error}</Notice>}
      <div className="flex gap-2.5">
        <Button variant="secondary" full onClick={onClose}>
          Cancel
        </Button>
        <Button variant="accent" full loading={busy} onClick={save}>
          Save Account
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * For transfer and POS payments: which bank account or terminal it went to,
 * with a way to add one (the phone's record-payment and checkout picker).
 */
export function AccountPicker({ method, accounts, value, onChange }: { method: string; accounts: PaymentAccount[]; value: string; onChange: (id: string, name: string) => void }) {
  const [adding, setAdding] = useState(false);
  if (method !== "transfer" && method !== "pos" && method !== "mixed") return null;
  const pos = method === "pos";
  const mixed = method === "mixed";
  const relevant = accountsFor(accounts, method);
  const label = pos ? "POS Terminal / Bank" : mixed ? "Bank Paid To (Transfer portion)" : "Bank Paid To";
  return (
    <div>
      {relevant.length > 0 ? (
        <>
          <Field id="acct" label={label} className="mb-1.5">
            <select
              id="acct"
              value={value}
              onChange={(e) => {
                const found = relevant.find((a) => a.id === e.target.value);
                onChange(e.target.value, found?.name ?? "");
              }}
              className={inputClass}
            >
              <option value="">-- Select {mixed ? "Bank Paid To" : label} --</option>
              {relevant.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </Field>
          {!mixed && (
            <button type="button" onClick={() => setAdding(true)} className="text-[12.5px] font-medium text-ra-brand-text px-1 hover:underline">
              + Add new {pos ? "POS terminal" : "bank account"}
            </button>
          )}
        </>
      ) : mixed ? (
        <button type="button" onClick={() => setAdding(true)} className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] border border-dashed border-ra-line-strong text-[12.5px] font-medium text-ra-brand-text hover:bg-ra-wash">
          + Add bank for transfer portion
          <Icon name="plus" size={14} />
        </button>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="w-full flex items-center gap-2.5 p-3 rounded-[12px] border border-ra-line bg-ra-paper hover:bg-ra-wash text-left">
          <span className="w-8 h-8 rounded-full bg-ra-brand-tint text-ra-brand-text inline-flex items-center justify-center">
            <Icon name={pos ? "credit-card" : "send"} size={15} />
          </span>
          <span className="flex-1">
            <span className="block text-[13px] font-semibold">No {pos ? "POS terminals" : "bank accounts"} saved yet</span>
            <span className="block text-[11.5px] text-ra-stone mt-0.5">Add one to track inflows by {pos ? "terminal" : "bank"}.</span>
          </span>
          <Icon name="plus-circle" size={18} className="text-ra-brand-text" />
        </button>
      )}
      {adding && <AddAccountSheet initialChannel={pos ? "pos" : "transfer"} onClose={() => setAdding(false)} onSaved={(a) => onChange(a.id, a.name)} />}
    </div>
  );
}

const channelBadge = (c: PaymentAccountChannel) =>
  c === "transfer" ? <Badge tone="info">Transfer</Badge> : c === "pos" ? <Badge tone="warning">POS / Card</Badge> : <Badge tone="success">Transfer &amp; POS</Badge>;

/** Business Settings: the accounts and terminals payments are received into. */
export function PaymentAccountsSection() {
  const b = useBusiness();
  const accounts = usePaymentAccounts();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<PaymentAccount | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async (a: PaymentAccount) => {
    setBusy(true);
    try {
      await submitBatch(buildPaymentAccountRemove(a), { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  return (
    <section className="rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-5">
      <h2 className="text-[17px] font-semibold tracking-[-0.3px]">Bank Accounts &amp; POS Terminals</h2>
      <p className="text-[12.5px] text-ra-stone mt-0.5 mb-3">Save the accounts and POS terminals you use to receive payments.</p>
      {accounts.length > 0 ? (
        <ul className="flex flex-col gap-2 mb-3">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-2.5 p-3 rounded-[14px] bg-ra-paper border border-ra-line-soft">
              <span className={`w-9 h-9 rounded-full inline-flex items-center justify-center ${a.channel === "pos" ? "bg-ra-amber-tint text-ra-amber" : "bg-ra-brand-tint text-ra-brand-text"}`}>
                <Icon name={a.channel === "pos" ? "credit-card" : "send"} size={16} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-bold truncate">{a.name}</span>
                <span className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  {channelBadge(a.channel)}
                  {a.account_number ? <span className="text-[11.5px] text-ra-stone">Acc: {a.account_number}</span> : null}
                </span>
              </span>
              <button type="button" onClick={() => setRemoving(a)} aria-label={`Remove ${a.name}`} className="w-8 h-8 inline-flex items-center justify-center rounded-[9px] text-ra-red-text hover:bg-ra-red-tint">
                <Icon name="trash-2" size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center text-center gap-1 my-2.5 p-4 rounded-[14px] bg-ra-paper">
          <Icon name="credit-card" size={24} className="text-ra-stone" />
          <p className="text-[13px] font-medium">No bank accounts or POS terminals added yet.</p>
          <p className="text-[11.5px] text-ra-stone">Add your accounts so cashiers can select them when customers pay by transfer or POS.</p>
        </div>
      )}
      <Button variant="secondary" full onClick={() => setAdding(true)}>
        + Add Bank or POS Account
      </Button>
      {adding && <AddAccountSheet onClose={() => setAdding(false)} />}
      {removing && (
        <Sheet title="Remove Account" onClose={() => setRemoving(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">Are you sure you want to remove &ldquo;{removing.name}&rdquo;? Past transactions recorded with this account will remain intact.</p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="danger" full loading={busy} onClick={() => remove(removing)}>
              Remove
            </Button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
