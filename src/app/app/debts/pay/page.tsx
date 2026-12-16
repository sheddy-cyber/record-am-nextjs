"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { EXPENSE_PAYMENT_METHODS } from "@/components/app/expenseMeta";
import { MoneyInput } from "@/components/app/fields";
import { BackHeader, Panel, TwoColumn } from "@/components/app/Page";
import { AccountPicker, usePaymentAccounts } from "@/components/app/PaymentAccounts";
import { useQueryParam } from "@/components/app/People";
import { RecordsEmpty } from "@/components/app/summary";
import { showToast } from "@/components/app/Toast";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { markMatchingAsRead } from "@/lib/client/notifications";
import { naira } from "@/lib/format";
import { overlayDebts } from "@/lib/data/overlay";
import { fetchOpenDebts } from "@/lib/data/queries";
import { buildRepayment, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { PaymentMethod } from "@/lib/shared/types";

const num = (v: string) => {
  const n = parseFloat(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const fixed = (n: number) => String(Math.max(0, Number(n.toFixed(2))));

/** The phone's Record Payment screen: part or all of what a customer owes. */
export default function RecordPaymentPage() {
  const b = useBusiness();
  const router = useRouter();
  const id = useQueryParam("id");
  const debts = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  const debt = useMemo(() => (id && debts.data ? overlayDebts(debts.data, b.pending).find((d) => d.id === id) ?? null : null), [id, debts.data, b.pending]);
  const accounts = usePaymentAccounts();

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [cash, setCash] = useState("");
  const [transfer, setTransfer] = useState("");
  const [accountId, setAccountId] = useState("");
  const [bankName, setBankName] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A split follows the total: change one part and the other makes up the rest (as on the phone).
  const changeAmount = (v: string) => {
    setAmount(v);
    if (method === "mixed") {
      const total = num(v) || 0;
      const c = num(cash);
      setTransfer(Number.isFinite(c) ? fixed(total - c) : total > 0 ? String(total) : "");
    }
  };
  const changeMethod = (m: PaymentMethod) => {
    setMethod(m);
    setAccountId("");
    setBankName("");
    if (m === "mixed") {
      const total = num(amount) || 0;
      if (!cash && !transfer && total > 0) setTransfer(String(total));
    }
  };
  const changeCash = (v: string) => {
    setCash(v);
    const total = num(amount) || 0;
    if (v === "") setTransfer(total > 0 ? String(total) : "");
    else if (Number.isFinite(num(v))) setTransfer(fixed(total - num(v)));
  };
  const changeTransfer = (v: string) => {
    setTransfer(v);
    const total = num(amount) || 0;
    if (v === "") setCash(total > 0 ? String(total) : "");
    else if (Number.isFinite(num(v))) setCash(fixed(total - num(v)));
  };

  if (id === undefined || (id && !debts.data && !debts.error)) return <p className="text-[14px] text-ra-stone">Loading…</p>;
  if (!debt)
    return (
      <div className="max-w-[560px]">
        <BackHeader href="/app/debts" title="Record Payment" />
        <RecordsEmpty
          icon="credit-card"
          title="Debt not found"
          text="This debt record could not be loaded."
          action={
            <ButtonLink href="/app/debts" size="sm" variant="secondary">
              Go Back
            </ButtonLink>
          }
        />
      </div>
    );

  const total = num(amount) || 0;
  const splitSum = (num(cash) || 0) + (num(transfer) || 0);
  const splitOff = Math.abs(Number(splitSum.toFixed(2)) - Number(total.toFixed(2))) > 0.01;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!debt) return;
    if (!total || total <= 0) return setError("Enter a valid repayment amount.");
    if (total > Number(debt.balance) + 0.001) return setError(`This payment exceeds the current balance of ${naira(debt.balance)}.`);
    let c: number | undefined;
    let t: number | undefined;
    if (method === "mixed") {
      c = num(cash) || 0;
      t = num(transfer) || 0;
      if (c < 0 || t < 0) return setError("Cash and transfer amounts must be positive numbers.");
      if (splitOff) return setError(`The split total (${naira(splitSum)}) does not match the payment amount (${naira(total)}).`);
    }
    setBusy(true);
    setError(null);
    try {
      const result = await submitBatch(
        buildRepayment({
          userId: b.userId,
          debt,
          amount: total,
          paymentMethod: method,
          cashAmount: c,
          transferAmount: t,
          paymentAccountId: accountId || undefined,
          bankName: bankName.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      // Paid: the overdue reminder for this debt is done with.
      const name = debt.customer_name.trim().toLowerCase();
      markMatchingAsRead(
        b.userId,
        (n) => n.type === "debt_reminder" && (n.data?.debtId === debt.id || (debt.customer_id && n.data?.customerId === debt.customer_id) || (typeof n.data?.customer === "string" && n.data.customer.trim().toLowerCase() === name)),
      );
      if (result === "synced") showToast("Payment recorded", `${naira(total)} recorded.`);
      router.back();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The payment couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[1040px]">
      <BackHeader href="/app/debts" title="Record Payment" subtitle={debt.customer_name} />
      <TwoColumn
        asideFirst
        aside={
          <>
            <div className="rounded-[22px] bg-ra-card border border-ra-line p-[18px]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-medium tracking-[0.5px] text-ra-stone">Outstanding Balance</p>
                  <p className="text-[32px] font-bold text-ra-red mt-1 ra-num">{naira(debt.balance)}</p>
                </div>
                <button type="button" onClick={() => changeAmount(String(debt.balance))} className="px-3 py-1.5 rounded-full bg-ra-brand-tint border border-ra-brand-border text-[12px] font-bold text-ra-brand-text hover:opacity-80">
                  Pay in Full
                </button>
              </div>
              <p className="text-[12.5px] leading-[18px] text-ra-graphite mt-2.5">Payments are automatically tracked and reconciled into today&apos;s revenue.</p>
            </div>
          <Panel title="This debt" className="hidden xl:block">
            <dl className="text-[13.5px]">
              {[
                { label: "Owed at first", value: naira(debt.original_amount) },
                { label: "Paid so far", value: naira(debt.amount_paid) },
                { label: "Recorded", value: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(debt.created_at)) },
                ...(debt.due_date ? [{ label: "Due", value: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(debt.due_date)) }] : []),
                { label: "From", value: debt.sale_id ? "A sale" : "Recorded debt" },
              ].map((r) => (
                <div key={r.label} className="flex justify-between gap-4 py-2 border-b border-ra-line-soft last:border-0">
                  <dt className="text-ra-stone">{r.label}</dt>
                  <dd className="font-medium ra-num text-right">{r.value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          </>
        }
      >
      <form onSubmit={save} className="rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-[18px] flex flex-col gap-3.5">
        <Field id="ra" label="Amount Being Paid" required className="mb-0">
          <MoneyInput id="ra" value={amount} onChange={changeAmount} required autoFocus />
        </Field>
        <Field id="rm" label="Payment Method" className="mb-0">
          <select id="rm" value={method} onChange={(e) => changeMethod(e.target.value as PaymentMethod)} className={inputClass}>
            {EXPENSE_PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        {(method === "transfer" || method === "pos") && (
          <AccountPicker
            method={method}
            accounts={accounts}
            value={accountId}
            onChange={(acc, name) => {
              setAccountId(acc);
              setBankName(name);
            }}
          />
        )}
        {method === "mixed" && (
          <div className="rounded-[14px] bg-ra-paper border border-ra-line p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold">Mixed Payment Split</p>
              <p className="text-[12px] font-medium text-ra-brand-text ra-num">Total: {naira(total)}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field id="rc" label="Cash Portion" className="mb-0">
                <MoneyInput id="rc" value={cash} onChange={changeCash} />
              </Field>
              <Field id="rt" label="Transfer Portion" className="mb-0">
                <MoneyInput id="rt" value={transfer} onChange={changeTransfer} />
              </Field>
            </div>
            <AccountPicker
              method="mixed"
              accounts={accounts}
              value={accountId}
              onChange={(acc, name) => {
                setAccountId(acc);
                setBankName(name);
              }}
            />
            {splitOff ? (
              <p className="flex items-center gap-1.5 rounded-[9px] bg-ra-red-tint p-2 text-[12px] font-medium text-ra-red-text">
                <Icon name="alert-circle" size={14} />
                Split ({naira(splitSum)}) does not match amount ({naira(total)})
              </p>
            ) : (
              <p className="text-[12px] font-medium text-ra-green-text ra-num">
                Cash {naira(num(cash) || 0)} · Transfer: {naira(num(transfer) || 0)}
              </p>
            )}
          </div>
        )}
        <Field id="rn" label="Notes" className="mb-0">
          <input id="rn" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="Optional reference or payment note" className={inputClass} />
        </Field>
        {total > 0 && total >= Number(debt.balance) - 0.001 && <Notice tone="success">This clears the debt.</Notice>}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Confirm Repayment
        </Button>
      </form>
      </TwoColumn>
    </div>
  );
}
