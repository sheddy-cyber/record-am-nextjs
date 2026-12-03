"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput, Segmented } from "@/components/app/fields";
import Icon from "@/components/ra/Icon";
import { Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { parseAmount } from "@/lib/format";
import { localDateString } from "@/lib/data/queries";
import { buildExpense, submitBatch } from "@/lib/data/save";
import { EXPENSE_CATEGORIES } from "@/lib/shared/constants";
import type { PaymentMethod } from "@/lib/shared/types";

export default function NewExpensePage() {
  const b = useBusiness();
  const router = useRouter();
  const [category, setCategory] = useState("rent");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [date, setDate] = useState(localDateString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (parseAmount(amount) <= 0) return setError("Enter how much was spent.");
    if (date > localDateString()) return setError("The date can't be in the future.");
    setBusy(true);
    try {
      await submitBatch(
        buildExpense({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          category,
          description: description.trim() || EXPENSE_CATEGORIES.find((c) => c.value === category)?.label || category,
          amount: parseAmount(amount),
          paymentMethod: method,
          expenseDate: date,
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      router.push("/app/expenses");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The expense couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[560px]">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/app/expenses" aria-label="Back to expenses" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">Record expense</h1>
      </div>
      <form onSubmit={save} className="rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-6 flex flex-col gap-4">
        <Field id="ea" label="Amount" required className="mb-0">
          <MoneyInput id="ea" value={amount} onChange={setAmount} required autoFocus className="text-[20px]" />
        </Field>
        <Field id="ec" label="Category" className="mb-0">
          <select id="ec" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="ed" label="Description (optional)" className="mb-0">
          <TextInput id="ed" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="e.g. Shop rent for December" />
        </Field>
        <div>
          <p className="text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">Paid by</p>
          <Segmented
            label="Paid by"
            value={method}
            onChange={setMethod}
            options={[
              { value: "cash", label: "Cash" },
              { value: "transfer", label: "Transfer" },
              { value: "pos", label: "POS" },
            ]}
          />
        </div>
        <Field id="edate" label="Date" className="mb-0">
          <input id="edate" type="date" max={localDateString()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Save expense
        </Button>
      </form>
    </div>
  );
}
