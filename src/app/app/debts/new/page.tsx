"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { CustomerFields, MoneyInput } from "@/components/app/fields";
import { BackHeader, TwoColumn } from "@/components/app/Page";
import { showToast } from "@/components/app/Toast";
import { Button, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira, parseAmount } from "@/lib/format";
import { fetchCustomers } from "@/lib/data/queries";
import { buildDebt, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";

/** The phone's Record Debt screen: money a customer owes that didn't come from a sale. */
export default function RecordDebtPage() {
  const b = useBusiness();
  const router = useRouter();
  const customers = useLoader(`customers:${b.business.id}`, () => fetchCustomers(b.business.id));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Prefilled from a customer's page ("Record debt for …").
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (p.get("customer")) setName(p.get("customer")!);
    if (p.get("phone")) setPhone(p.get("phone")!);
    if (p.get("amount")) setAmount(p.get("amount")!);
    if (p.get("notes")) setNotes(p.get("notes")!);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter the customer name for this debt.");
    if (parseAmount(amount) <= 0) return setError("Enter a valid debt amount.");
    if (!notes.trim()) return setError("Please specify what this debt is for in the notes.");
    setBusy(true);
    setError(null);
    try {
      const result = await submitBatch(
        buildDebt({
          businessId: b.business.id,
          branchId: b.branch.id,
          customerName: name,
          customerPhone: phone,
          customers: customers.data ?? [],
          amount: parseAmount(amount),
          dueDate: due || undefined,
          notes: notes.trim(),
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      if (result === "synced") showToast("Debt recorded", `${name.trim()} · ${naira(parseAmount(amount))} recorded`);
      router.back();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The debt couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[1040px]">
      <BackHeader href="/app/debts" title="Record Debt" subtitle="Money a customer owes you" />
      <TwoColumn asideFirst aside={<>
      <div className="rounded-[18px] bg-ra-card border border-ra-line p-4">
        <p className="text-[13px] font-semibold mb-1">Standalone Debt vs. Credit Sale</p>
        <p className="text-[12.5px] leading-[18px] text-ra-graphite">
          Use this screen for prior customer balances, cash loans, or services. If you are selling items from inventory on credit, record it through{" "}
          <Link href="/app/sales/new" className="font-bold text-ra-brand-text underline">
            Record Sale
          </Link>{" "}
          so your stock is accurately deducted.
        </p>
      </div>
        </>}>
      <form onSubmit={save} className="rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-6 flex flex-col gap-4">
        <CustomerFields customers={customers.data ?? []} name={name} phone={phone} onName={setName} onPhone={setPhone} required />
        <Field id="da" label="Amount Owed" required className="mb-0">
          <MoneyInput id="da" value={amount} onChange={setAmount} required />
        </Field>
        <Field id="dd" label="Due Date" hint="Leave blank if this does not have a fixed repayment due date." className="mb-0">
          <input id="dd" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputClass} />
        </Field>
        <Field id="dn" label="Notes / Reason" required className="mb-0">
          <textarea
            id="dn"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={300}
            required
            placeholder="What was this debt or credit for?"
            className={`${inputClass} py-3 min-h-[92px] resize-y`}
          />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Record Debt
        </Button>
      </form>
      </TwoColumn>
    </div>
  );
}
