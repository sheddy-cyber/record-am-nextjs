"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { StatementSheet, useQueryParam } from "@/components/app/People";
import { PurchaseRow } from "@/components/app/PurchaseRow";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import { DateRangeFilter } from "@/components/app/DateRangeFilter";
import { AccountTotal, RecordsEmpty, StatStrip } from "@/components/app/summary";
import { isInRange, periodPhrase, resolveDateRange, type DateRangeValue } from "@/lib/shared/dateRanges";
import Sheet from "@/components/app/Sheet";
import { TwoColumn } from "@/components/app/Page";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { useOutbox } from "@/lib/data/outbox";
import { overlayPurchases } from "@/lib/data/overlay";
import { fetchSupplierDetail } from "@/lib/data/people";
import { itemsSummary } from "@/lib/data/purchases";
import { buildSupplierRemove, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";

/** The phone's supplier profile: what you've bought from them, what you owe, statement and manage options. */
export default function SupplierPage() {
  const b = useBusiness();
  const router = useRouter();
  const id = useQueryParam("id");
  const detail = useLoader(id && b.includeCosts ? `supplier:${id}` : null, () => fetchSupplierDetail(id!, b.business.id));
  const outbox = useOutbox();
  const [statement, setStatement] = useState(false);
  const [range, setRange] = useState<DateRangeValue>({ preset: "all" });
  const resolved = resolveDateRange(range);
  const filtered = Boolean(resolved.from && resolved.to);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const d = detail.data;
  // Unsynced goods records from or to this supplier, laid over the server's.
  const waiting = useMemo(
    () => outbox.items.filter((i) => i.status === "pending" && i.businessId === b.business.id && i.meta?.purchase),
    [outbox.items, b.business.id],
  );
  const purchases = useMemo(() => {
    if (!d) return [];
    const mine = waiting.filter((i) => i.meta!.purchase!.row.supplier_id === d.supplier.id || d.purchases.some((p) => p.id === i.meta!.purchase!.row.id));
    return overlayPurchases(d.purchases, mine).filter((p) => p.supplier_id === d.supplier.id);
  }, [d, waiting]);

  if (!b.includeCosts) return <Notice tone="info">Suppliers and purchases are for the owner and managers of this business.</Notice>;
  if (id === null) return <Missing />;
  if (detail.error && !d) return <LoadError message="Couldn't load this supplier." onRetry={detail.reload} />;
  if (!d) return detail.data === null ? <Missing /> : <p className="text-[14px] text-ra-stone">Loading supplier…</p>;
  const s = d.supplier;
  const shown = purchases.filter((p) => isInRange(p.purchase_date || p.created_at.slice(0, 10), resolved.from, resolved.to));
  const changed = new Set(waiting.map((i) => i.meta!.purchase!.row.id));
  const owed =
    d.debts.filter((x) => !x.purchase_id || !changed.has(x.purchase_id)).reduce((sum, x) => sum + Number(x.balance), 0) +
    purchases.filter((p) => p.pending).reduce((sum, p) => sum + Number(p.amount_owed), 0);
  const bought = purchases.reduce((sum, p) => sum + Number(p.total_amount), 0);
  const last = purchases[0]?.purchase_date || purchases[0]?.created_at;

  const remove = async () => {
    setBusy(true);
    try {
      await submitBatch(buildSupplierRemove(s.id, s.name), { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      router.push("/app/suppliers");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The supplier couldn't be removed."));
      setBusy(false);
      setRemoving(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/app/suppliers" aria-label="Back to suppliers" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <span className="w-12 h-12 rounded-[14px] bg-ra-blue-tint text-ra-blue-text inline-flex items-center justify-center">
          <Icon name="truck" size={24} />
        </span>
        <div className="min-w-0">
          <h1 className="text-[26px] lg:text-[30px] font-semibold tracking-[-0.8px] truncate">{s.name}</h1>
          <p className="text-[14px] text-ra-stone truncate">{[s.phone, s.email, s.address].filter(Boolean).join(" · ") || "Supplier"}</p>
        </div>
      </div>
      <SavedCopyNote at={detail.savedAt} />

      <TwoColumn
        asideFirst
        width={400}
        aside={
          <div className="flex flex-col">
      <AccountTotal label="Total bought" amount={bought} note={`Across ${purchases.length} goods ${purchases.length === 1 ? "record" : "records"}`} />
      <div className={`grid ${b.canManageStock ? "grid-cols-3" : "grid-cols-2"} gap-2.5 mt-5`}>
        {b.canManageStock && <Tile href={`/app/purchases/new?supplier=${s.id}`} icon="truck" label="Record goods" primary />}
        {s.phone ? <Tile href={`tel:${s.phone.replace(/\s+/g, "")}`} icon="phone" label="Call" /> : <Tile href={`/app/suppliers/edit?id=${s.id}`} icon="edit-2" label="Edit" />}
        <Tile onClick={() => setStatement(true)} icon="share-2" label="Statement" />
      </div>
      <StatStrip
        className="mt-3 mb-6"
        stats={[
          { label: "Balance owed", value: naira(owed), tone: owed > 0 ? "danger" : undefined },
          { label: "Goods records", value: String(purchases.length) },
          { label: "Last delivery", value: last ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(last)) : "—" },
        ]}
      />
      {b.canManageStock && (
        <div className="flex gap-2 mb-5">
          <ButtonLink href={`/app/suppliers/edit?id=${s.id}`} variant="secondary" icon="edit-2" size="sm">
            Edit
          </ButtonLink>
          <Button variant="danger-soft" icon="trash-2" size="sm" onClick={() => setRemoving(true)}>
            Remove
          </Button>
        </div>
      )}
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

          </div>
        }
      >
      <section>
        <div className="flex items-baseline justify-between mb-2.5">
          <h2 className="text-[17px] font-semibold tracking-[-0.3px]">Goods bought</h2>
          {b.canManageStock && (
            <Link href={`/app/purchases/new?supplier=${s.id}`} className="text-[14px] font-medium text-ra-brand-text">
              Record goods
            </Link>
          )}
        </div>
        <DateRangeFilter value={range} onChange={setRange} className="mb-3" />
        {filtered && shown.length > 0 && (
          <StatStrip
            className="mb-3"
            stats={[
              { label: "Goods records", value: String(shown.length) },
              { label: "Total", value: naira(shown.reduce((x, p) => x + Number(p.total_amount), 0)) },
              { label: "Still owed", value: naira(shown.reduce((x, p) => x + Number(p.amount_owed), 0)), tone: shown.some((p) => Number(p.amount_owed) > 0) ? "danger" : undefined },
            ]}
          />
        )}
        {shown.length === 0 ? (
          <RecordsEmpty
            icon="package"
            title={`No goods recorded ${periodPhrase(range)}`}
            text={filtered ? "Try a different date range." : "Record goods bought to keep the balance and history up to date."}
            action={
              filtered ? (
                <Button size="sm" variant="secondary" onClick={() => setRange({ preset: "all" })}>
                  Show all time
                </Button>
              ) : b.canManageStock ? (
                <ButtonLink href={`/app/purchases/new?supplier=${s.id}`} size="sm" variant="secondary" icon="plus">
                  Record goods bought
                </ButtonLink>
              ) : undefined
            }
          />
        ) : (
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {shown.map((p) => (
              <PurchaseRow key={p.id} p={p} canEdit={b.canManageStock} hideSupplier />
            ))}
          </ul>
        )}
      </section>

      </TwoColumn>

      {statement && (
        <StatementSheet
          kind="supplier"
          person={s}
          totalTrade={bought}
          owed={owed}
          periodLabel={filtered ? resolved.label : undefined}
          lines={shown.map((p) => ({
            reference: p.purchase_number,
            description: itemsSummary(p),
            date: p.purchase_date || p.created_at,
            total: Number(p.total_amount),
            paid: Number(p.amount_paid),
            balance: Number(p.amount_owed),
          }))}
          onClose={() => setStatement(false)}
        />
      )}

      {removing && (
        <Sheet title="Remove this supplier?" onClose={() => setRemoving(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {s.name} will be removed from your supplier list. Goods you bought from them and what you owe stay in your records.
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setRemoving(false)}>
              Keep
            </Button>
            <Button variant="danger" full loading={busy} onClick={remove}>
              Remove
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}


function Missing() {
  return (
    <div className="max-w-[420px]">
      <Notice tone="warning">This supplier couldn&apos;t be found. They may have been removed.</Notice>
      <ButtonLink href="/app/suppliers" variant="secondary" className="mt-4">
        Back to suppliers
      </ButtonLink>
    </div>
  );
}

function Tile({ href, onClick, icon, label, primary }: { href?: string; onClick?: () => void; icon: IconName; label: string; primary?: boolean }) {
  const cls = `flex flex-col items-center justify-center gap-1.5 min-h-[72px] rounded-[16px] text-[13px] font-semibold tracking-[-0.2px] transition-transform active:scale-[0.94] ${
    primary ? "bg-ra-ink text-ra-on-ink hover:opacity-90" : "bg-ra-card border border-ra-line hover:border-ra-line-strong"
  }`;
  const inner = (
    <>
      <Icon name={icon} size={21} />
      {label}
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
