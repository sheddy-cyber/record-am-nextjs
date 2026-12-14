"use client";

import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { SupplierTabs } from "@/components/app/People";
import { PurchaseRow } from "@/components/app/PurchaseRow";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import { DateRangeFilter } from "@/components/app/DateRangeFilter";
import { RecordsEmpty, StatStrip } from "@/components/app/summary";
import { isInRange, periodPhrase, resolveDateRange, type DateRangeValue } from "@/lib/shared/dateRanges";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { useOutbox } from "@/lib/data/outbox";
import { overlayPurchases } from "@/lib/data/overlay";
import { fetchPurchases } from "@/lib/data/purchases";
import { useLoader } from "@/lib/data/useLoader";

/** The phone's Purchases tab: everything bought into stock in this branch. */
export default function PurchasesPage() {
  const b = useBusiness();
  const outbox = useOutbox();
  const [range, setRange] = useState<DateRangeValue>({ preset: "all" });
  const resolved = resolveDateRange(range);
  const from = resolved.from;
  const to = resolved.to;
  const list = useLoader(b.includeCosts ? `purchases:${b.branch.id}:${from ?? "all"}:${to ?? ""}` : null, () => fetchPurchases(b.business.id, b.branch.id, from, to));

  const shown = useMemo(
    () =>
      overlayPurchases(
        list.data ?? [],
        outbox.items.filter((i) => i.status === "pending" && i.businessId === b.business.id && i.branchId === b.branch.id),
      ).filter((p) => isInRange(p.purchase_date || p.created_at.slice(0, 10), from, to)),
    [list.data, outbox.items, b.business.id, b.branch.id, from, to],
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
      <DateRangeFilter value={range} onChange={setRange} className="mb-3" />
      {shown.length > 0 && (
        <StatStrip
          className="mb-5 max-w-[720px]"
          stats={[
            { label: "Purchases", value: String(shown.length) },
            { label: "Total", value: naira(total) },
            { label: "Still owed", value: naira(owed), tone: owed > 0 ? "danger" : undefined },
          ]}
        />
      )}
      {list.error && <LoadError message="Couldn't load goods bought." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />
      {!list.data && !list.error ? (
        <p className="text-[14px] text-ra-stone">Loading goods bought…</p>
      ) : (
        <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
          {shown.length === 0 ? (
            <li className="p-1">
              <RecordsEmpty
                icon="package"
                title={`No purchases ${periodPhrase(range)}`}
                text={from ? "Try a different date range." : "Record goods you buy into stock to keep costs and supplier balances right."}
                action={
                  from ? (
                    <Button size="sm" variant="secondary" onClick={() => setRange({ preset: "all" })}>
                      Show all time
                    </Button>
                  ) : undefined
                }
              />
            </li>
          ) : (
            shown.map((p) => <PurchaseRow key={p.id} p={p} canEdit={b.canManageStock} />)
          )}
        </ul>
      )}
    </>
  );
}

