"use client";

import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { SupplierTabs } from "@/components/app/People";
import { PurchaseRow } from "@/components/app/PurchaseRow";
import { EmptyRow, LoadError, SavedCopyNote } from "@/components/app/records";
import { ButtonLink, Notice } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { useOutbox } from "@/lib/data/outbox";
import { overlayPurchases } from "@/lib/data/overlay";
import { fetchPurchases } from "@/lib/data/purchases";
import { localDateString } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";

type Range = "today" | "7d" | "30d" | "all";
const RANGES: { value: Range; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];
const PHRASE: Record<Range, string> = { today: "today", "7d": "in the last 7 days", "30d": "in the last 30 days", all: "yet" };

function fromDate(range: Range) {
  if (range === "all") return undefined;
  const d = new Date();
  d.setDate(d.getDate() - (range === "today" ? 0 : range === "7d" ? 6 : 29));
  return localDateString(d);
}

/** The phone's Purchases tab: everything bought into stock in this branch. */
export default function PurchasesPage() {
  const b = useBusiness();
  const outbox = useOutbox();
  const [range, setRange] = useState<Range>("30d");
  const from = fromDate(range);
  const list = useLoader(b.includeCosts ? `purchases:${b.branch.id}:${range}` : null, () => fetchPurchases(b.business.id, b.branch.id, from));

  const shown = useMemo(
    () =>
      overlayPurchases(
        list.data ?? [],
        outbox.items.filter((i) => i.status === "pending" && i.businessId === b.business.id && i.branchId === b.branch.id),
      ).filter((p) => !from || (p.purchase_date || p.created_at.slice(0, 10)) >= from),
    [list.data, outbox.items, b.business.id, b.branch.id, from],
  );
  const total = shown.reduce((s, p) => s + Number(p.total_amount), 0);
  const owed = shown.reduce((s, p) => s + Number(p.amount_owed), 0);

  if (!b.includeCosts)
    return (
      <>
        <PageHeader title="Goods bought" />
        <Notice tone="info">Supplier balances and goods costs are for owners, managers and auditors only.</Notice>
      </>
    );

  return (
    <>
      <PageHeader
        title="Goods bought"
        subtitle={`Everything bought into stock at ${b.branch.name}`}
        actions={
          b.canManageStock ? (
            <ButtonLink href="/app/purchases/new" icon="plus">
              Record goods
            </ButtonLink>
          ) : undefined
        }
      />
      <SupplierTabs active="purchases" />
      <div className="max-w-[520px] mb-5">
        <Segmented label="Period" value={range} onChange={setRange} options={RANGES} />
      </div>
      <div className="grid grid-cols-3 gap-2 mb-5 max-w-[720px]">
        <Stat label="Goods records" value={String(shown.length)} />
        <Stat label="Total" value={naira(total)} />
        <Stat label="Still owed" value={naira(owed)} red={owed > 0} />
      </div>
      {list.error && <LoadError message="Couldn't load goods bought." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />
      {!list.data && !list.error ? (
        <p className="text-[14px] text-ra-stone">Loading goods bought…</p>
      ) : (
        <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
          {shown.length === 0 ? (
            <EmptyRow text={`No goods recorded ${PHRASE[range]}.`} />
          ) : (
            shown.map((p) => <PurchaseRow key={p.id} p={p} canEdit={b.canManageStock} />)
          )}
        </ul>
      )}
    </>
  );
}

function Stat({ label, value, red }: { label: string; value: string; red?: boolean }) {
  return (
    <div className="rounded-[14px] bg-ra-paper-deep px-3 py-2.5">
      <p className="text-[12px] text-ra-stone">{label}</p>
      <p className={`text-[16px] font-semibold ra-num mt-0.5 truncate ${red ? "text-ra-red-text" : ""}`}>{value}</p>
    </div>
  );
}
