"use client";

// Shared by the Customers and Suppliers screens: the add/edit form (as the
// phone's customer-create/-edit and supplier-create/-edit) and the printable
// statement (as the phone's lib/reports.ts counterparty statement).
import Link from "next/link";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { buildCustomerSave, buildSupplierSave, submitBatch } from "@/lib/data/save";
import type { CustomerStatement } from "@/lib/shared/customerStatement";

/** A value from the address bar (read after load, so cached offline pages work for any id). */
export function useQueryParam(name: string): string | null | undefined {
  const [value, setValue] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(new URLSearchParams(window.location.search).get(name));
  }, [name]);
  return value;
}

/** Suppliers | Goods bought, as the phone's segmented Suppliers screen. */
export function SupplierTabs({ active }: { active: "suppliers" | "purchases" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex-1 h-10 inline-flex items-center justify-center rounded-[11px] text-[14px] font-medium transition-colors ${on ? "bg-ra-card text-ra-ink shadow-[0_1px_2px_rgba(0,18,25,0.08)]" : "text-ra-graphite hover:text-ra-ink"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Suppliers and goods bought" className="flex gap-1 p-1 rounded-[14px] bg-ra-paper-deep max-w-[420px] mb-5">
      {tab("/app/suppliers", "Suppliers", active === "suppliers")}
      {tab("/app/purchases", "Goods bought", active === "purchases")}
    </nav>
  );
}

export interface PersonDraft {
  id?: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

export function PersonForm({ kind, initial, onSaved }: { kind: "customer" | "supplier"; initial?: PersonDraft; onSaved: (id: string, synced: boolean) => void }) {
  const b = useBusiness();
  const [draft, setDraft] = useState<PersonDraft>(initial ?? { name: "", phone: "", email: "", address: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof PersonDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const isCustomer = kind === "customer";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!draft.name.trim()) return setError(isCustomer ? "Add the customer's name." : "Supplier name is required.");
    if (draft.email.trim() && !/^\S+@\S+\.\S+$/.test(draft.email.trim())) return setError("That email address doesn't look right.");
    setBusy(true);
    try {
      const input = { ...draft, businessId: b.business.id };
      const batch = isCustomer ? buildCustomerSave(input) : buildSupplierSave(input);
      const state = await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      onSaved(batch.personId, state === "synced");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "It couldn't be saved. Try again."));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-[560px]" noValidate>
      <Field id="p-name" label={isCustomer ? "Full name" : "Supplier or business name"} required>
        <input id="p-name" value={draft.name} onChange={set("name")} maxLength={120} autoFocus className={inputClass} placeholder={isCustomer ? "e.g. Chioma Okafor" : "e.g. Dangote Foods Ltd"} />
      </Field>
      <Field id="p-phone" label="Phone number">
        <input id="p-phone" type="tel" value={draft.phone} onChange={set("phone")} maxLength={30} className={inputClass} placeholder="08012345678" />
      </Field>
      <Field id="p-email" label="Email">
        <input id="p-email" type="email" value={draft.email} onChange={set("email")} maxLength={120} className={inputClass} placeholder={isCustomer ? "customer@email.com" : "supplier@email.com"} />
      </Field>
      <Field id="p-address" label="Address">
        <input id="p-address" value={draft.address} onChange={set("address")} maxLength={200} className={inputClass} placeholder={isCustomer ? "Customer address" : "Supplier address"} />
      </Field>
      <Field id="p-notes" label="Notes">
        <textarea
          id="p-notes"
          value={draft.notes}
          onChange={set("notes")}
          maxLength={500}
          rows={3}
          className={`${inputClass} resize-y`}
          placeholder={isCustomer ? "Any notes about this customer…" : "What they supply and any useful notes…"}
        />
      </Field>
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <Button type="submit" size="lg" loading={busy}>
        {draft.id ? "Save changes" : isCustomer ? "Add customer" : "Add supplier"}
      </Button>
    </form>
  );
}

// ─── Statements ─────────────────────────────────────────────────────────────

const day = (iso: string) => new Intl.DateTimeFormat("en-NG", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso));

export interface StatementPerson {
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

interface SupplierLine {
  reference: string;
  description: string;
  date: string;
  total: number;
  paid: number;
  balance: number;
}

/** The statement on paper: light in any theme, printable or saved as PDF from the print dialog. */
export function StatementSheet({
  kind,
  person,
  ledger,
  lines,
  totalTrade,
  owed,
  onClose,
  periodLabel,
}: {
  /** For a chosen period (the phone's date filter): shown on the statement. */
  periodLabel?: string;
  kind: "customer" | "supplier";
  person: StatementPerson;
  /** Customers: every sale and payment with the balance after each. */
  ledger?: CustomerStatement;
  /** Suppliers: goods records. */
  lines?: SupplierLine[];
  totalTrade: number;
  owed: number;
  onClose: () => void;
}) {
  const b = useBusiness();
  const isCustomer = kind === "customer";
  const title = isCustomer ? "Customer statement" : "Supplier statement";
  const contact = [person.phone, person.email, person.address].filter(Boolean).join(" · ");
  const metrics = ledger
    ? [
        { label: "Total charged", value: naira(ledger.totals.charged) },
        { label: "Total paid", value: naira(ledger.totals.paid) },
        ...(ledger.totals.forgiven ? [{ label: "Total forgiven", value: naira(ledger.totals.forgiven) }] : []),
        { label: "Balance owed", value: naira(ledger.closingBalance), due: ledger.closingBalance > 0 },
      ]
    : [
        { label: "Goods purchased", value: naira(totalTrade) },
        { label: "We owe", value: naira(owed), due: owed > 0 },
        { label: "Goods records listed", value: String(lines?.length ?? 0) },
      ];
  const rows = ledger
    ? ledger.entries.map((e) => ({ key: `${e.kind}-${e.id}`, date: e.date, title: e.description, ref: e.reference, charged: e.charged, paid: e.paid, forgiven: e.forgiven, balance: e.balance }))
    : (lines ?? []).map((l, i) => ({ key: `${l.reference}-${i}`, date: l.date, title: l.description, ref: l.reference, charged: l.total, paid: l.paid, forgiven: 0, balance: l.balance }));

  return (
    <Sheet title={title} onClose={onClose} wide>
      <div className="-mx-1 overflow-x-auto">
        <div className="ra-receipt min-w-[560px] rounded-[14px] border border-ra-line overflow-hidden text-[12px]">
          <div className="bg-[#001219] text-white px-5 py-5 break-inside-avoid">
            <p className="text-[18px] font-semibold">{b.business.name}</p>
            <p className="text-white/65 text-[11.5px] mt-0.5">{b.branch.name}</p>
            <p className="text-[15px] font-semibold mt-4">{title}</p>
            <p className="text-white/85 text-[13px] font-medium mt-0.5">{person.name}</p>
            {contact ? <p className="text-white/60 text-[11px] mt-0.5">{contact}</p> : null}
            {periodLabel ? <p className="text-white/75 text-[11.5px] mt-1.5">Period: {periodLabel}</p> : null}
          </div>
          <div className="flex border-b border-ra-line break-inside-avoid">
            {metrics.map((m) => (
              <div key={m.label} className="flex-1 px-4 py-3 border-r border-ra-line last:border-0">
                <p className="text-[9.5px] font-semibold tracking-[0.6px] uppercase text-ra-stone">{m.label}</p>
                <p className={`text-[15px] font-semibold mt-1 ra-num ${"due" in m && m.due ? "text-ra-red-text" : ""}`}>{m.value}</p>
              </div>
            ))}
          </div>
          <p className="px-4 pt-3 pb-2 text-[11px] text-ra-stone">
            {periodLabel
              ? `${periodLabel}. ${ledger ? `Opening balance brought forward: ${naira(ledger.openingBalance)}. ` : ""}Every ${ledger ? "sale and payment" : "goods record"} in the period, in date order.`
              : ledger
                ? "Whole account. Every sale and payment in date order, with what was owed after each."
                : `Latest ${rows.length} goods records.`}
          </p>
          {rows.length === 0 ? (
            <p className="px-4 py-6 text-center text-ra-stone">No activity yet.</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left text-[9.5px] uppercase tracking-[0.5px] text-ra-graphite border-b border-ra-line">
                  <th className="px-4 py-2 font-semibold">Date</th>
                  <th className="px-2 py-2 font-semibold">Details</th>
                  <th className="px-2 py-2 font-semibold text-right">{ledger ? "Charged" : "Total"}</th>
                  <th className="px-2 py-2 font-semibold text-right">Paid</th>
                  <th className="px-4 py-2 font-semibold text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-b border-ra-line-soft align-top">
                    <td className="px-4 py-2.5 whitespace-nowrap text-ra-graphite">{day(r.date)}</td>
                    <td className="px-2 py-2.5">
                      <span className="block font-medium text-ra-ink">{r.title}</span>
                      <span className="block text-[10.5px] text-ra-stone">{r.ref}</span>
                    </td>
                    <td className="px-2 py-2.5 text-right font-medium ra-num">{r.charged ? naira(r.charged) : "—"}</td>
                    <td className="px-2 py-2.5 text-right font-medium ra-num text-ra-green-text">
                      {r.forgiven ? <span className="text-ra-amber-text">{naira(r.forgiven)} forgiven</span> : r.paid ? naira(r.paid) : "—"}
                    </td>
                    <td className={`px-4 py-2.5 text-right font-semibold ra-num ${r.balance > 0 ? "text-ra-red-text" : ""}`}>{naira(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="flex justify-between px-4 py-3 text-[10px] text-ra-stone border-t border-dashed border-ra-line">
            <span>Record Am · {title}</span>
            <span>Printed {new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date())}</span>
          </p>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-ra-stone flex items-center gap-1.5">
        <Icon name="info" size={14} /> To keep it as a PDF, choose &quot;Save as PDF&quot; in the print window.
      </p>
      <div className="mt-4">
        <Button icon="printer" full onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </div>
    </Sheet>
  );
}
