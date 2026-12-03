"use client";

import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { CustomerFields, MoneyInput, Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import { Badge, Button, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { dayOf, naira, parseAmount } from "@/lib/format";
import { fetchCustomers, fetchOpenDebts, localDateString } from "@/lib/data/queries";
import { buildDebt, buildRepayment, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { overlayDebts } from "@/lib/data/overlay";
import { SALE_PAYMENT_METHODS } from "@/lib/shared/constants";
import { cleanSaleNotes } from "@/lib/shared/records";
import type { CustomerDebt, PaymentMethod } from "@/lib/shared/types";

export default function DebtsPage() {
  const b = useBusiness();
  const debts = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  const [query, setQuery] = useState("");
  const [paying, setPaying] = useState<CustomerDebt | null>(null);
  const [adding, setAdding] = useState(false);
  const today = localDateString();

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return overlayDebts(debts.data ?? [], b.pending).filter((d) => !q || d.customer_name.toLowerCase().includes(q) || d.customer_phone?.includes(q));
  }, [debts.data, b.pending, query]);
  const total = rows.reduce((s, d) => s + Number(d.balance ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Debts"
        subtitle={debts.data ? `${naira(total)} owed by ${rows.length} ${rows.length === 1 ? "customer" : "customers"}` : "Who owes you, and what's been paid."}
        actions={
          <Button icon="plus" onClick={() => setAdding(true)}>
            Record debt
          </Button>
        }
      />
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or phone" aria-label="Search debts" className={`${inputClass} sm:max-w-[360px] mb-5`} />
      {debts.error && <LoadError message="Couldn't load debts." onRetry={debts.reload} />}
      <SavedCopyNote at={debts.savedAt} />

      <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {!debts.data && [0, 1, 2].map((i) => <li key={i} className="h-36 rounded-[18px] bg-ra-paper-deep animate-pulse" />)}
        {debts.data && rows.length === 0 && <li className="text-[15px] text-ra-stone">{query ? "No one matches." : "Nobody owes you. Nice."}</li>}
        {rows.map((d) => {
          const overdue = d.due_date && d.due_date < today;
          const note = cleanSaleNotes(d.notes);
          return (
            <li key={d.id} className="rounded-[18px] bg-ra-card border border-ra-line p-4 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[16px] font-semibold tracking-[-0.2px] truncate">{d.customer_name}</p>
                  <p className="text-[13px] text-ra-stone">
                    {d.customer_phone ? `${d.customer_phone} · ` : ""}
                    {d.sale_id ? "From a sale" : "Recorded debt"} · {dayOf(d.created_at)}
                  </p>
                </div>
                {d.pending ? <Badge tone="warning">Not synced</Badge> : overdue ? <Badge tone="danger">Overdue</Badge> : d.status === "partial" ? <Badge tone="warning">Part paid</Badge> : <Badge tone="neutral">Unpaid</Badge>}
              </div>
              <p className="text-[24px] font-semibold tracking-[-0.6px] ra-num mt-3 text-ra-red-text">{naira(d.balance)}</p>
              <p className="text-[13px] text-ra-stone ra-num">
                of {naira(d.original_amount)}
                {d.amount_paid > 0 ? ` · ${naira(d.amount_paid)} paid` : ""}
                {d.due_date ? ` · due ${dayOf(d.due_date)}` : ""}
              </p>
              {note ? <p className="text-[13px] text-ra-graphite mt-1 truncate">“{note}”</p> : null}
              <Button variant="secondary" size="sm" icon="credit-card" className="mt-4 self-start" onClick={() => setPaying(d)}>
                Record payment
              </Button>
            </li>
          );
        })}
      </ul>

      {paying && <PaymentSheet debt={paying} onClose={() => setPaying(null)} />}
      {adding && <DebtSheet onClose={() => setAdding(false)} />}
    </>
  );
}

function PaymentSheet({ debt, onClose }: { debt: CustomerDebt; onClose: () => void }) {
  const b = useBusiness();
  const [amount, setAmount] = useState(String(debt.balance));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [cash, setCash] = useState("");
  const [transfer, setTransfer] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = method === "mixed" ? parseAmount(cash) + parseAmount(transfer) : parseAmount(amount);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (value <= 0) return setError("Enter the amount paid.");
    if (value > Number(debt.balance) + 0.001) return setError(`That's more than the ${naira(debt.balance)} still owed.`);
    setBusy(true);
    setError(null);
    try {
      await submitBatch(
        buildRepayment({
          userId: b.userId,
          debt,
          amount: value,
          paymentMethod: method,
          cashAmount: method === "mixed" ? parseAmount(cash) : undefined,
          transferAmount: method === "mixed" ? parseAmount(transfer) : undefined,
          notes: notes.trim() || undefined,
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      onClose();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The payment couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <Sheet title={`Payment from ${debt.customer_name}`} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <p className="text-[14px] text-ra-graphite -mt-2 ra-num">{naira(debt.balance)} still owed.</p>
        <Segmented label="Payment method" value={method} onChange={setMethod} options={SALE_PAYMENT_METHODS} />
        {method === "mixed" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field id="pc" label="Cash" className="mb-0">
              <MoneyInput id="pc" value={cash} onChange={setCash} />
            </Field>
            <Field id="pt" label="Transfer" className="mb-0">
              <MoneyInput id="pt" value={transfer} onChange={setTransfer} />
            </Field>
          </div>
        ) : (
          <Field id="pa" label="Amount paid" className="mb-0">
            <MoneyInput id="pa" value={amount} onChange={setAmount} autoFocus />
          </Field>
        )}
        <Field id="pn" label="Note (optional)" className="mb-0">
          <input id="pn" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} className={inputClass} />
        </Field>
        {value > 0 && value >= Number(debt.balance) - 0.001 && <Notice tone="success">This clears the debt.</Notice>}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Save payment · {naira(value)}
        </Button>
      </form>
    </Sheet>
  );
}

function DebtSheet({ onClose }: { onClose: () => void }) {
  const b = useBusiness();
  const customers = useLoader(`customers:${b.business.id}`, () => fetchCustomers(b.business.id));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter who owes you.");
    if (parseAmount(amount) <= 0) return setError("Enter the amount owed.");
    setBusy(true);
    setError(null);
    try {
      await submitBatch(
        buildDebt({
          businessId: b.business.id,
          branchId: b.branch.id,
          customerName: name,
          customerPhone: phone,
          customers: customers.data ?? [],
          amount: parseAmount(amount),
          dueDate: due || undefined,
          notes: notes.trim() || undefined,
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      onClose();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The debt couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Record a debt" onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <CustomerFields customers={customers.data ?? []} name={name} phone={phone} onName={setName} onPhone={setPhone} required />
        <div className="grid grid-cols-2 gap-3">
          <Field id="da" label="Amount owed" required className="mb-0">
            <MoneyInput id="da" value={amount} onChange={setAmount} required />
          </Field>
          <Field id="dd" label="Pay back by (optional)" className="mb-0">
            <input id="dd" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field id="dn" label="What it's for (optional)" className="mb-0">
          <input id="dn" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} className={inputClass} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Save debt
        </Button>
      </form>
    </Sheet>
  );
}
