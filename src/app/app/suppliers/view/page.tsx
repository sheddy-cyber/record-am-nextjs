"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { StatementSheet, useQueryParam } from "@/components/app/People";
import { PurchaseRow } from "@/components/app/PurchaseRow";
import { EmptyRow, ListCard, LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { dayOf, naira } from "@/lib/format";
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

      <div className="rounded-[22px] bg-ra-paper-deep p-5 mb-5">
        <p className="text-[13.5px] font-medium text-ra-graphite">Total bought</p>
        <p className="text-[34px] font-semibold tracking-[-1px] ra-num">{naira(bought)}</p>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <Stat label="You owe" value={naira(owed)} red={owed > 0} />
          <Stat label="Goods records" value={String(purchases.length)} />
          <Stat label="Last delivery" value={last ? dayOf(last) : "—"} />
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          {b.canManageStock && (
            <ButtonLink href={`/app/purchases/new?supplier=${s.id}`} icon="plus" size="sm">
              Record goods
            </ButtonLink>
          )}
          {s.phone ? (
            <ButtonLink href={`tel:${s.phone.replace(/\s+/g, "")}`} variant="secondary" icon="phone" size="sm" external>
              Call
            </ButtonLink>
          ) : null}
          <Button variant="secondary" icon="file-text" size="sm" onClick={() => setStatement(true)}>
            Statement
          </Button>
          {b.canManageStock && (
            <>
              <ButtonLink href={`/app/suppliers/edit?id=${s.id}`} variant="secondary" icon="edit" size="sm">
                Edit
              </ButtonLink>
              <Button variant="danger-soft" icon="trash" size="sm" onClick={() => setRemoving(true)}>
                Remove
              </Button>
            </>
          )}
        </div>
      </div>
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      <ListCard
        title="Goods bought"
        action={
          b.canManageStock ? (
            <Link href={`/app/purchases/new?supplier=${s.id}`} className="text-[14px] font-medium text-ra-brand-text">
              Record goods
            </Link>
          ) : undefined
        }
        empty={purchases.length === 0 ? <EmptyRow text="No goods recorded from this supplier yet." /> : undefined}
      >
        {purchases.map((p) => (
          <PurchaseRow key={p.id} p={p} canEdit={b.canManageStock} hideSupplier />
        ))}
      </ListCard>

      {statement && (
        <StatementSheet
          kind="supplier"
          person={s}
          totalTrade={bought}
          owed={owed}
          lines={purchases.map((p) => ({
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

function Stat({ label, value, red }: { label: string; value: string; red?: boolean }) {
  return (
    <div className="rounded-[14px] bg-ra-card px-3 py-2.5">
      <p className="text-[12px] text-ra-stone">{label}</p>
      <p className={`text-[16px] font-semibold ra-num mt-0.5 ${red ? "text-ra-red-text" : ""}`}>{value}</p>
    </div>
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
