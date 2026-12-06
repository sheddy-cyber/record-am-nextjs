"use client";

import { useState } from "react";
import Icon from "@/components/ra/Icon";
import { Badge, type BadgeTone } from "@/components/ra/ui";
import { count, dayOf, naira, timeOf } from "@/lib/format";
import { PAYMENT_METHOD_LABEL } from "@/lib/shared/constants";
import { cleanSaleNotes } from "@/lib/shared/records";
import type { ShownActivity } from "@/lib/data/overlay";
import SaleActions from "./SaleActions";

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  paid: { label: "Paid", tone: "success" },
  partial: { label: "Part paid", tone: "warning" },
  credit: { label: "On credit", tone: "danger" },
  forgiven: { label: "Forgiven", tone: "neutral" },
};

/** One sale or debt payment, as in the phone app's activity list; opens to show items. */
export function ActivityRow({
  a,
  showDay,
  select,
}: {
  a: ShownActivity;
  showDay?: boolean;
  /** Choosing records (Sales): the row ticks instead of opening. */
  select?: { selected: boolean; disabled: boolean; onToggle: () => void };
}) {
  const [open, setOpen] = useState(false);
  const status = a.kind === "debt_repayment" ? { label: "Debt payment", tone: "info" as BadgeTone } : STATUS[a.payment_status] ?? STATUS.paid;
  const note = cleanSaleNotes(a.notes);
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      <button
        type="button"
        onClick={() => (select ? !select.disabled && select.onToggle() : setOpen((o) => !o))}
        aria-expanded={select ? undefined : open}
        aria-pressed={select ? select.selected : undefined}
        aria-disabled={select?.disabled || undefined}
        title={select?.disabled ? (a.pending ? "Available once this has synced" : "Only sales can be chosen") : undefined}
        className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${select?.disabled ? "opacity-50 cursor-default" : "hover:bg-ra-wash"} ${select?.selected ? "bg-ra-wash" : ""}`}
      >
        {select && (
          <span
            aria-hidden="true"
            className={`w-[22px] h-[22px] rounded-full border-2 inline-flex items-center justify-center shrink-0 ${select.selected ? "bg-ra-ink border-ra-ink text-ra-on-ink" : "border-ra-line-strong"}`}
          >
            {select.selected && <Icon name="check" size={13} />}
          </span>
        )}
        <span className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 ${a.kind === "sale" ? "bg-ra-brand-tint text-ra-brand-text" : "bg-ra-blue-tint text-ra-blue-text"}`}>
          <Icon name={a.kind === "sale" ? "receipt" : "credit-card"} size={20} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-medium truncate">{a.customer_name}</span>
          <span className="block text-[13px] text-ra-stone truncate">
            {showDay ? `${dayOf(a.created_at)}, ` : ""}
            {timeOf(a.created_at)} · {a.kind === "sale" ? a.items_summary || a.reference : a.reference}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className="block text-[15px] font-semibold ra-num">{naira(a.kind === "sale" ? a.total_amount : a.amount_paid)}</span>
          <span className="block mt-0.5">
            {a.pending ? <Badge tone="warning">Not synced</Badge> : <Badge tone={status.tone}>{status.label}</Badge>}
          </span>
        </span>
      </button>
      {open && !select && (
        <div className="px-4 pb-4 pl-[68px] text-[14px] text-ra-graphite">
          {a.items && a.items.length > 0 && (
            <ul className="mb-2">
              {a.items.map((item, i) => (
                <li key={i} className="flex justify-between gap-3 py-0.5">
                  <span className="truncate">
                    {count(item.quantity)} × {item.product_name}
                  </span>
                  <span className="ra-num">{naira(item.total_price)}</span>
                </li>
              ))}
            </ul>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[13px]">
            {a.discount_amount ? (
              <>
                <dt className="text-ra-stone">Discount</dt>
                <dd className="text-right ra-num">{naira(a.discount_amount)}</dd>
              </>
            ) : null}
            <dt className="text-ra-stone">Paid ({PAYMENT_METHOD_LABEL[a.payment_method] ?? a.payment_method})</dt>
            <dd className="text-right ra-num">{naira(a.amount_paid)}</dd>
            {a.amount_owed > 0 ? (
              <>
                <dt className="text-ra-stone">{a.kind === "sale" ? "Owed" : "Still owed"}</dt>
                <dd className="text-right ra-num text-ra-red-text">{naira(a.amount_owed)}</dd>
              </>
            ) : null}
            {a.sold_by_name ? (
              <>
                <dt className="text-ra-stone">{a.kind === "sale" ? "Sold by" : "Recorded by"}</dt>
                <dd className="text-right">{a.sold_by_name}</dd>
              </>
            ) : null}
            <dt className="text-ra-stone">Reference</dt>
            <dd className="text-right">{a.reference}</dd>
          </dl>
          {note ? <p className="mt-2 text-[13px]">“{note}”</p> : null}
          <SaleActions a={a} />
        </div>
      )}
    </li>
  );
}

export function ListCard({ title, action, children, empty }: { title: string; action?: React.ReactNode; children: React.ReactNode; empty?: React.ReactNode }) {
  return (
    <section className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
        <h2 className="text-[17px] font-semibold tracking-[-0.2px]">{title}</h2>
        {action}
      </header>
      {empty ?? <ul>{children}</ul>}
    </section>
  );
}

export function EmptyRow({ text }: { text: string }) {
  return <p className="px-4 pb-5 pt-1 text-[14px] text-ra-stone">{text}</p>;
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-[14px] bg-ra-amber-tint text-ra-amber-text p-3 text-[14px] flex items-center justify-between gap-3">
      <span className="flex items-center gap-2">
        <Icon name="wifi-off" size={17} />
        {message}
      </span>
      <button type="button" onClick={onRetry} className="font-semibold underline shrink-0">
        Retry
      </button>
    </div>
  );
}

/** Said when a screen shows the copy this device saved, because the server can't be reached. */
export function SavedCopyNote({ at }: { at: string | null }) {
  if (!at) return null;
  const when = new Date(at);
  const sameDay = when.toDateString() === new Date().toDateString();
  return (
    <p className="mb-4 text-[13px] text-ra-stone flex items-center gap-1.5">
      <Icon name="clock" size={14} />
      Showing what this device saved {sameDay ? "at" : "on"} {sameDay ? timeOf(at) : `${dayOf(at)}, ${timeOf(at)}`}, plus anything recorded since.
    </p>
  );
}
