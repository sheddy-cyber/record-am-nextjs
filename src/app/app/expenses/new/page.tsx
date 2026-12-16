"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Pill } from "@/components/app/DateRangeFilter";
import { EXPENSE_PAYMENT_METHODS } from "@/components/app/expenseMeta";
import { MoneyInput } from "@/components/app/fields";
import { useQueryParam } from "@/components/app/People";
import Sheet from "@/components/app/Sheet";
import { Panel, TwoColumn } from "@/components/app/Page";
import { IconBox } from "@/components/app/summary";
import { expenseCategoryMeta } from "@/components/app/expenseMeta";
import { showToast } from "@/components/app/Toast";
import Icon from "@/components/ra/Icon";
import { Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira, parseAmount } from "@/lib/format";
import { overlayExpenses } from "@/lib/data/overlay";
import { fetchExpenses, localDateString } from "@/lib/data/queries";
import { buildExpense, buildExpenseDelete, buildExpenseUpdate, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { EXPENSE_CATEGORIES } from "@/lib/shared/constants";
import type { Expense, PaymentMethod } from "@/lib/shared/types";

const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDateString(d);
};

/** The phone's expense form: record a new one, or (with ?id=) change or delete one. */
export default function ExpenseFormPage() {
  const b = useBusiness();
  const router = useRouter();
  const id = useQueryParam("id");
  const ownerOrManager = b.role === "owner" || b.role === "manager";
  const ownOnly = ownerOrManager ? undefined : b.userId;
  const list = useLoader(id ? `expenses:${b.branch.id}:${ownOnly ?? "all"}` : null, () => fetchExpenses(b.business.id, b.branch.id, undefined, undefined, ownOnly));
  const editing: Expense | null = id && list.data ? overlayExpenses(list.data, b.pending).find((e) => e.id === id) ?? null : null;

  const [category, setCategory] = useState("rent");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [date, setDate] = useState(localDateString());
  const [filled, setFilled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fill the form once the expense being changed is known.
  useEffect(() => {
    if (!editing || filled) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setCategory(editing.category);
    setDescription(editing.description);
    setAmount(String(editing.amount));
    setMethod(editing.payment_method);
    setDate(editing.expense_date);
    setFilled(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [editing, filled]);

  const notYours = Boolean(editing && !ownerOrManager && editing.recorded_by && editing.recorded_by !== b.userId);
  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!description.trim()) return setError("Enter a short description for this expense.");
    if (parseAmount(amount) <= 0) return setError("Enter a valid expense amount.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError("Choose the date of the expense.");
    if (date > localDateString()) return setError("The date can't be in the future.");
    setBusy(true);
    const details = { category, description: description.trim(), amount: parseAmount(amount), paymentMethod: method, expenseDate: date };
    try {
      const result = await submitBatch(
        editing ? buildExpenseUpdate(editing, details) : buildExpense({ businessId: b.business.id, branchId: b.branch.id, userId: b.userId, ...details }),
        ctx,
      );
      if (result === "synced") showToast(editing ? "Expense updated" : "Expense recorded", `${details.description} · ${naira(details.amount)}`);
      router.push("/app/expenses");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The expense couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    setBusy(true);
    try {
      if ((await submitBatch(buildExpenseDelete(editing.id, editing.description), ctx)) === "synced") showToast("Expense deleted", `${editing.description} removed`);
      router.push("/app/expenses");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The expense couldn't be deleted."));
      setBusy(false);
      setDeleting(false);
    }
  }

  if (id && !editing) {
    return (
      <div className="max-w-[560px]">
        {list.error ? (
          <Notice tone="warning">Couldn&apos;t load this expense. Check your connection.</Notice>
        ) : list.data ? (
          <Notice tone="warning">This expense couldn&apos;t be found. It may have been deleted.</Notice>
        ) : (
          <p className="text-[14px] text-ra-stone">Loading expense…</p>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1040px]">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/app/expenses" aria-label="Back to expenses" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <div>
          <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">{editing ? "Edit expense" : "Record expense"}</h1>
          <p className="text-[15px] text-ra-graphite">{editing ? "Change the details" : "Money spent running the business"}</p>
        </div>
      </div>
      {notYours ? (
        <Notice tone="warning">You can only view or edit expenses that you recorded.</Notice>
      ) : (
        <TwoColumn aside={<ExpensePreview category={category} description={description} amount={amount} method={method} date={date} />}>
        <form onSubmit={save} className="rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-6 flex flex-col gap-4">
          <Field id="ec" label="Category" required className="mb-0">
            <select id="ec" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="ed" label="Description" required className="mb-0">
            <TextInput id="ed" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} required placeholder="e.g. March shop rent, generator diesel" />
          </Field>
          <Field id="ea" label="Amount" required className="mb-0">
            <MoneyInput id="ea" value={amount} onChange={setAmount} required />
          </Field>
          <Field id="em" label="Payment method" className="mb-0">
            <select id="em" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={inputClass}>
              {EXPENSE_PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <div>
            <Field id="edate" label="Date" className="mb-0">
              <input id="edate" type="date" max={localDateString()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
            <div className="flex gap-2 mt-2">
              <Pill label="Today" active={date === localDateString()} onClick={() => setDate(localDateString())} />
              <Pill label="Yesterday" active={date === yesterday()} onClick={() => setDate(yesterday())} />
            </div>
          </div>
          {error && <Notice tone="danger">{error}</Notice>}
          <div className="flex flex-col gap-3 mt-2.5">
            <Button type="submit" variant="accent" size="lg" full loading={busy && !deleting}>
              {editing ? "Save changes" : "Save expense"}
            </Button>
            {editing && (
              <Button variant="ghost" icon="trash-2" full disabled={busy} onClick={() => setDeleting(true)} className="!text-ra-red-text">
                Delete expense
              </Button>
            )}
          </div>
        </form>
        </TwoColumn>
      )}

      {deleting && editing && (
        <Sheet title="Delete Expense" onClose={() => setDeleting(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            Are you sure you want to delete &ldquo;{editing.description}&rdquo; ({naira(editing.amount)})?
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <Button variant="danger" full loading={busy} onClick={remove}>
              Delete
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Wide screens: the expense as it will be saved, as the list will show it. */
function ExpensePreview({ category, description, amount, method, date }: { category: string; description: string; amount: string; method: string; date: string }) {
  const meta = expenseCategoryMeta(category);
  const value = parseFloat(amount.replace(/,/g, "")) || 0;
  const when = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T00:00`)) : "—";
  return (
    <Panel title="You're recording" className="hidden xl:block">
      <div className="flex items-center gap-3">
        <IconBox icon={meta.icon} tint={meta.tint} size={44} glyph={20} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium truncate">{description.trim() || meta.label}</p>
          <p className="text-[12.5px] text-ra-stone truncate">
            {meta.label} · {EXPENSE_PAYMENT_METHODS.find((m) => m.value === method)?.label ?? method}
          </p>
        </div>
      </div>
      <p className="text-[32px] font-semibold tracking-[-1px] ra-num mt-4">{naira(value)}</p>
      <p className="text-[13px] text-ra-stone">{when}</p>
    </Panel>
  );
}
