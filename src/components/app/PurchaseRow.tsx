"use client";

import Link from "next/link";
import Icon from "@/components/ra/Icon";
import { Badge } from "@/components/ra/ui";
import { dayOf, naira } from "@/lib/format";
import { itemsSummary, type PurchaseRecord } from "@/lib/data/purchases";

/** One goods record, as the phone's purchase rows: who, what, when, and whether it is paid. */
export function PurchaseRow({ p, canEdit, hideSupplier }: { p: PurchaseRecord; canEdit: boolean; hideSupplier?: boolean }) {
  const body = (
    <>
      <span className="w-10 h-10 rounded-[12px] bg-ra-paper-deep inline-flex items-center justify-center shrink-0">
        <Icon name="box" size={19} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium truncate">{hideSupplier ? itemsSummary(p) : p.supplier_name || "No supplier"}</span>
        {!hideSupplier && <span className="block text-[13px] text-ra-graphite truncate">{itemsSummary(p)}</span>}
        <span className="block text-[13px] text-ra-stone truncate">
          {dayOf(p.purchase_date ? `${p.purchase_date}T12:00:00` : p.created_at)} · {p.purchase_number}
        </span>
      </span>
      <span className="text-right shrink-0">
        <span className="block text-[15px] font-semibold ra-num">{naira(p.total_amount)}</span>
        <span className="flex justify-end gap-1 mt-0.5">
          {p.pending ? <Badge tone="warning">Not synced</Badge> : null}
          {Number(p.amount_owed) > 0 ? <Badge tone="danger">Owe {naira(p.amount_owed)}</Badge> : <Badge tone="success">Paid</Badge>}
        </span>
      </span>
    </>
  );
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      {canEdit ? (
        <Link href={`/app/purchases/new?edit=${p.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-ra-wash" aria-label={`Open goods record ${p.purchase_number}`}>
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3.5">{body}</div>
      )}
    </li>
  );
}
