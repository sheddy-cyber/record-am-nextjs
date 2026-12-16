"use client";

import { useState } from "react";
import Icon from "@/components/ra/Icon";
import { count, dayOf, naira, timeOf } from "@/lib/format";
import { cleanSaleNotes, isDebtForgiven } from "@/lib/shared/records";
import { readForgivenTag } from "@/lib/shared/noteTags";
import { receiptMethod } from "@/lib/shared/receiptFigures";
import { splitFromNote } from "@/lib/data/receipts";
import Avatar from "./Avatar";
import type { ShownActivity } from "@/lib/data/overlay";
import SaleActions from "./SaleActions";

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** "Forgiven ₦5,500", or just "Debt forgiven" for older records that didn't keep the amount. */
const forgivenLabel = (notes?: string | null) => {
  const amount = readForgivenTag(notes ?? null)?.amount;
  return amount ? `Forgiven ${naira(amount)}` : "Debt forgiven";
};

/** What a card shows about a sale or payment (the phone's SaleActivityCard). */
function describe(a: ShownActivity) {
  const repayment = a.kind === "debt_repayment";
  const paid = num(a.amount_paid);
  const total = num(a.total_amount);
  const higherPayment = !repayment && paid > total;
  const display = higherPayment ? paid : total;
  const forgiven = isDebtForgiven(a.payment_status, a.notes ?? null);
  const owed = forgiven ? 0 : num(a.amount_owed);
  // A sale marked 'mixed' with no split recorded was a single payment.
  const method = receiptMethod(a, Math.max(paid, repayment ? total : 0), splitFromNote(a.notes))?.label ?? "Not paid yet";
  return { repayment, higherPayment, display, paid, total, owed, forgiven, method };
}


/** Item lines as the card lists them: a payment above the total is spread over the items. */
function itemLines(a: ShownActivity, d: ReturnType<typeof describe>) {
  const lines = (a.items ?? []).filter(Boolean);
  const base = lines.reduce((s, i) => s + num(i.total_price), 0) || d.total || 1;
  let remaining = d.higherPayment ? d.paid : 0;
  return lines.map((item, idx) => {
    const qty = num(item.quantity);
    let total = num(item.total_price);
    let each: number | undefined = item.unit_price == null ? undefined : num(item.unit_price);
    if (d.higherPayment) {
      if (lines.length === 1) total = d.paid;
      else if (idx === lines.length - 1) total = remaining;
      else {
        total = Number(((num(item.total_price) / base) * d.paid).toFixed(2));
        remaining = Number((remaining - total).toFixed(2));
      }
      each = Number((total / (qty || 1)).toFixed(2));
    } else if (each === undefined && qty > 0) each = Number((total / qty).toFixed(2));
    const name = item.product_name && item.product_name !== "Unknown Item" && item.product_name !== "Unknown" ? item.product_name : "Item";
    return { qty, name, each, total, discount: num(item.discount_amount) };
  });
}

/** One sale or debt payment, as on the phone's Sales tab; opens to show items and actions. */
export function ActivityRow({
  a,
  showDay,
  select,
  defaultOpen,
}: {
  a: ShownActivity;
  showDay?: boolean;
  /** Choosing records (Sales): the row ticks instead of opening. */
  select?: { selected: boolean; disabled: boolean; onToggle: () => void };
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const d = describe(a);
  const note = cleanSaleNotes(a.notes);
  const lines = itemLines(a, d);
  const discount = num(a.discount_amount);
  return (
    // The extra columns follow the list's own width (container queries), so a
    // narrow list beside a side panel keeps the compact row.
    <li className="@container border-b border-ra-line-soft last:border-0" id={`activity-${a.kind}-${a.id}`}>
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
        <Avatar name={a.customer_name || "Walk-in"} size={38} />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-medium truncate">{a.customer_name || "Walk-in customer"}</span>
          <span className="block text-[13px] text-ra-stone truncate">
            {d.repayment ? "Debt payment" : a.items_summary || "Sale"}
            {" · "}
            {showDay ? `${dayOf(a.created_at)}, ` : ""}
            {timeOf(a.created_at)}
          </span>
        </span>
        {/* Wide screens: how it was paid and who recorded it, as columns. */}
        <span className="hidden @[720px]:block w-[170px] shrink-0 text-[13px] text-ra-graphite truncate">{d.method}</span>
        <span className="hidden @[900px]:block w-[140px] shrink-0 text-[13px] text-ra-stone truncate">{a.sold_by_name ?? ""}</span>
        <span className="text-right shrink-0 max-w-[50%] @[720px]:w-[150px]">
          <span className={`block text-[15px] font-semibold ra-num ${d.repayment ? "text-ra-green-text" : ""}`}>
            {d.repayment ? "+" : ""}
            {naira(d.display)}
          </span>
          <span className={`block mt-0.5 text-[12.5px] truncate ${a.pending ? "text-ra-amber-text" : d.owed > 0 ? "text-ra-red-text" : "text-ra-stone"}`}>
            {a.pending ? "Not synced" : d.owed > 0 ? `Owes ${naira(d.owed)}` : d.forgiven ? forgivenLabel(a.notes) : <>
                <span className="@[720px]:hidden">{d.method}</span>
                <span className="hidden @[720px]:inline">{d.repayment ? "Debt payment" : "Paid"}</span>
              </>}
          </span>
        </span>
      </button>
      {open && !select && (
        <div className="px-4 pb-4 pl-[66px] text-[14px] text-ra-graphite @[720px]:grid @[720px]:grid-cols-[minmax(0,320px)_minmax(0,1fr)] @[720px]:gap-6 @[720px]:items-start">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px] mb-2.5">
            <dt className="text-ra-stone">Payment</dt>
            <dd className="text-right font-medium text-ra-ink">{d.method}</dd>
            {a.sold_by_name ? (
              <>
                <dt className="text-ra-stone">Recorded by</dt>
                <dd className="text-right font-medium text-ra-ink">{a.sold_by_name}</dd>
              </>
            ) : null}
            {a.reference ? (
              <>
                <dt className="text-ra-stone">Reference</dt>
                <dd className="text-right font-medium text-ra-ink">{a.reference}</dd>
              </>
            ) : null}
            {note ? (
              <>
                <dt className="text-ra-stone">Note</dt>
                <dd className="text-right font-medium text-ra-ink">{note}</dd>
              </>
            ) : null}
          </dl>
          {lines.length > 0 ? (
            <div className="rounded-[12px] bg-ra-paper-deep p-3">
              <p className="text-[12px] font-semibold uppercase tracking-[0.4px] text-ra-stone mb-1.5">Items</p>
              <ul>
                {lines.map((item, idx) => (
                  <li key={idx} className="flex justify-between gap-3 py-1">
                    <span className="min-w-0">
                      <span className="block text-ra-ink">
                        {count(item.qty)}x {item.name}
                      </span>
                      {item.each !== undefined ? <span className="block text-[11.5px] text-ra-stone">{naira(item.each)} each</span> : null}
                      {item.discount > 0 && !d.higherPayment ? <span className="block text-[11.5px] text-ra-amber-text">Discount: -{naira(item.discount)}</span> : null}
                    </span>
                    <span className="ra-num text-ra-ink font-medium">{naira(item.total)}</span>
                  </li>
                ))}
              </ul>
              {discount > 0 && !d.higherPayment ? (
                <div className="mt-1.5 pt-1.5 border-t border-ra-line text-[13px]">
                  <p className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="ra-num">{naira(num(a.subtotal) > 0 ? a.subtotal : d.total + discount)}</span>
                  </p>
                  <p className="flex justify-between text-ra-amber-text">
                    <span>Discount</span>
                    <span className="ra-num">-{naira(discount)}</span>
                  </p>
                  <p className="flex justify-between font-semibold text-ra-ink">
                    <span>Total</span>
                    <span className="ra-num">{naira(d.display)}</span>
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-[13px] text-ra-stone">No item details available.</p>
          )}
          <div className="@[720px]:col-span-2">
            <SaleActions a={a} />
          </div>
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
