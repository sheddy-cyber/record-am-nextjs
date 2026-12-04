"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { StatementSheet, useQueryParam } from "@/components/app/People";
import { ActivityRow, EmptyRow, ListCard, LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { dayOf, naira } from "@/lib/format";
import { fetchCustomerDetail, fetchCustomerStatement } from "@/lib/data/people";
import { overlayActivities } from "@/lib/data/overlay";
import { buildCustomerRemove, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { CustomerStatement } from "@/lib/shared/customerStatement";

/** The phone's customer profile: totals, what's unpaid, their sales, statement and manage options. */
export default function CustomerPage() {
  const b = useBusiness();
  const router = useRouter();
  const id = useQueryParam("id");
  const detail = useLoader(id ? `customer:${id}:${b.includeCosts}` : null, () => fetchCustomerDetail(id!, b.business.id, b.includeCosts));
  const [statement, setStatement] = useState<CustomerStatement | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const d = detail.data;
  const sales = useMemo(
    () => {
      if (!d) return [];
      // Unsynced sales to this customer, and unsynced changes to their sales.
      const mine = b.pending.filter(
        (i) =>
          (i.meta?.activity?.kind === "sale" && i.meta.activity.customer_name === d.customer.name) ||
          (i.meta?.replaces?.kind === "sale" && d.sales.some((s) => s.id === i.meta!.replaces!.id)),
      );
      return overlayActivities(d.sales, mine);
    },
    [d, b.pending],
  );
  const unpaid = (d?.debts ?? []).filter((x) => x.status !== "settled" && Number(x.balance) > 0);
  const owed = unpaid.reduce((s, x) => s + Number(x.balance), 0);
  const spent = sales.reduce((s, x) => s + Number(x.total_amount), 0);

  if (id === null) return <Missing />;
  if (detail.error && !d) return <LoadError message="Couldn't load this customer." onRetry={detail.reload} />;
  if (!d) return detail.loading || id === undefined || detail.data === undefined ? <p className="text-[14px] text-ra-stone">Loading customer…</p> : <Missing />;
  const c = d.customer;

  const openStatement = async () => {
    setPreparing(true);
    setError(null);
    try {
      setStatement(await fetchCustomerStatement(d, b.business.id, b.includeCosts));
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The statement couldn't be prepared. Check your connection."));
    } finally {
      setPreparing(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await submitBatch(buildCustomerRemove(c.id, c.name), { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      router.push("/app/customers");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The customer couldn't be removed."));
      setBusy(false);
      setRemoving(false);
    }
  };

  const sellTo = `/app/sales/new?customer=${encodeURIComponent(c.name)}${c.phone ? `&phone=${encodeURIComponent(c.phone)}` : ""}`;

  return (
    <>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/app/customers" aria-label="Back to customers" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <span className="w-12 h-12 rounded-full bg-ra-brand-tint text-ra-brand-text text-[18px] font-semibold inline-flex items-center justify-center">
          {c.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="text-[26px] lg:text-[30px] font-semibold tracking-[-0.8px] truncate">{c.name}</h1>
          <p className="text-[14px] text-ra-stone truncate">{[c.phone, c.email, c.address].filter(Boolean).join(" · ") || "Customer"}</p>
        </div>
      </div>
      <SavedCopyNote at={detail.savedAt} />

      <div className="rounded-[22px] bg-ra-paper-deep p-5 mb-5">
        <p className="text-[13.5px] font-medium text-ra-graphite">Total spent</p>
        <p className="text-[34px] font-semibold tracking-[-1px] ra-num">{naira(spent)}</p>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <Stat label="Balance owed" value={naira(owed)} red={owed > 0} />
          <Stat label="Sales" value={String(sales.length)} />
          <Stat label="Last sale" value={sales[0] ? dayOf(sales[0].created_at) : "—"} />
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <ButtonLink href={sellTo} icon="receipt" size="sm">
            Record sale
          </ButtonLink>
          {c.phone ? (
            <ButtonLink href={`tel:${c.phone.replace(/\s+/g, "")}`} variant="secondary" icon="phone" size="sm" external>
              Call
            </ButtonLink>
          ) : null}
          <Button variant="secondary" icon="file-text" size="sm" loading={preparing} onClick={openStatement}>
            Statement
          </Button>
          <ButtonLink href={`/app/customers/edit?id=${c.id}`} variant="secondary" icon="edit" size="sm">
            Edit
          </ButtonLink>
          <Button variant="danger-soft" icon="trash" size="sm" onClick={() => setRemoving(true)}>
            Remove
          </Button>
        </div>
      </div>
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      {unpaid.length > 0 && (
        <div className="mb-5">
          <ListCard title="Unpaid" action={<Link href="/app/debts" className="text-[14px] font-medium text-ra-brand-text">Record a payment</Link>}>
            {unpaid.map((x) => (
              <li key={x.id} className="flex items-center gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-medium">{dayOf(x.created_at)}</span>
                  <span className="block text-[13px] text-ra-stone">
                    {naira(x.original_amount)} · {naira(x.amount_paid)} paid{x.due_date ? ` · due ${dayOf(x.due_date)}` : ""}
                  </span>
                </span>
                <span className="text-[15px] font-semibold ra-num text-ra-red-text">{naira(x.balance)}</span>
              </li>
            ))}
          </ListCard>
        </div>
      )}

      <ListCard
        title="Sales"
        action={
          <Link href={sellTo} className="text-[14px] font-medium text-ra-brand-text">
            Record sale
          </Link>
        }
        empty={sales.length === 0 ? <EmptyRow text="No sales to this customer yet." /> : undefined}
      >
        {sales.map((a) => (
          <ActivityRow key={a.id} a={a} showDay />
        ))}
      </ListCard>

      {statement && (
        <StatementSheet
          kind="customer"
          person={c}
          ledger={statement}
          totalTrade={spent}
          owed={statement.closingBalance}
          onClose={() => setStatement(null)}
        />
      )}

      {removing && (
        <Sheet title="Remove this customer?" onClose={() => setRemoving(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {c.name} will be removed from your customer list. Their past sales and debts stay in your records.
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
      <Notice tone="warning">This customer couldn&apos;t be found. They may have been removed.</Notice>
      <ButtonLink href="/app/customers" variant="secondary" className="mt-4">
        Back to customers
      </ButtonLink>
    </div>
  );
}
