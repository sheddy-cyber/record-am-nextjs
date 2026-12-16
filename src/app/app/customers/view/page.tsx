"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { StatementSheet, useQueryParam } from "@/components/app/People";
import { ActivityRow, LoadError, SavedCopyNote } from "@/components/app/records";
import { DateRangeFilter } from "@/components/app/DateRangeFilter";
import { AccountTotal, RecordGroup, RecordRow, RecordsEmpty, StatStrip } from "@/components/app/summary";
import { periodPhrase, resolveDateRange, type DateRangeValue } from "@/lib/shared/dateRanges";
import Sheet from "@/components/app/Sheet";
import { TwoColumn } from "@/components/app/Page";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { fetchCustomerDetail, fetchCustomerSalesInRange, fetchCustomerStatement } from "@/lib/data/people";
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
  const [range, setRange] = useState<DateRangeValue>({ preset: "all" });
  const resolved = resolveDateRange(range);
  const filtered = Boolean(resolved.from && resolved.to);
  const [managing, setManaging] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const d = detail.data;
  const inRange = useLoader(filtered && d && id ? `customer-range:${id}:${resolved.from}:${resolved.to}:${b.includeCosts}` : null, () =>
    fetchCustomerSalesInRange(d!, b.business.id, b.includeCosts, resolved.from!, resolved.to!),
  );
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
  const shownSales = filtered ? inRange.data ?? [] : sales;
  const owedOn = (x: { amount_owed?: number; payment_status?: string }) => (x.payment_status === "forgiven" ? 0 : Number(x.amount_owed || 0));
  const period = {
    count: shownSales.length,
    total: shownSales.reduce((s, x) => s + Number(x.total_amount || 0), 0),
    owed: shownSales.reduce((s, x) => s + owedOn(x), 0),
  };

  if (id === null) return <Missing />;
  if (detail.error && !d) return <LoadError message="Couldn't load this customer." onRetry={detail.reload} />;
  if (!d) return detail.loading || id === undefined || detail.data === undefined ? <p className="text-[14px] text-ra-stone">Loading customer…</p> : <Missing />;
  const c = d.customer;

  const openStatement = async () => {
    setPreparing(true);
    setError(null);
    try {
      setStatement(await fetchCustomerStatement(d, b.business.id, b.includeCosts, filtered ? { from: resolved.from, to: resolved.to } : undefined));
      setManaging(false);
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
        <button type="button" onClick={() => setManaging(true)} aria-label="Manage customer" className="ml-auto w-10 h-10 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="more-horizontal" size={20} />
        </button>
      </div>
      <SavedCopyNote at={detail.savedAt} />

      <TwoColumn
        asideFirst
        width={400}
        aside={
          <div className="flex flex-col">
      <AccountTotal label="Total spent" amount={spent} note={`Across ${sales.length} ${sales.length === 1 ? "sale" : "sales"}`} />
      <div className="grid grid-cols-3 gap-2.5 mt-5">
        <ActionTile href={sellTo} icon="receipt" label="Record sale" primary />
        {c.phone ? <ActionTile href={`tel:${c.phone.replace(/\s+/g, "")}`} icon="phone" label="Call" /> : <ActionTile href={`/app/customers/edit?id=${c.id}`} icon="edit-2" label="Edit" />}
        <ActionTile onClick={openStatement} icon="share-2" label={preparing ? "Preparing…" : "Statement"} />
      </div>
      <StatStrip
        className="mt-3 mb-6"
        stats={[
          { label: "Balance owed", value: naira(owed), tone: owed > 0 ? "danger" : undefined },
          { label: "Sales", value: String(sales.length) },
          { label: "Last sale", value: sales[0] ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(sales[0].created_at)) : "—" },
        ]}
      />
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      {unpaid.length > 0 && (
        <section className="mb-6">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 className="text-[17px] font-semibold tracking-[-0.3px]">Unpaid</h2>
            <Link href="/app/debts" className="text-[14px] font-medium text-ra-brand-text">
              Record a payment
            </Link>
          </div>
          <RecordGroup>
            {unpaid.map((x) => (
              <RecordRow
                key={x.id}
                icon="alert-circle"
                tint="red"
                title={new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(x.created_at))}
                detail={x.due_date ? `Due ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(x.due_date))}` : x.status === "partial" ? "Part paid" : "Not paid yet"}
                amount={naira(x.balance)}
                status={{ label: "Owed", tone: "danger" }}
                href={`/app/debts/pay?id=${x.id}`}
              />
            ))}
          </RecordGroup>
        </section>
      )}

          </div>
        }
      >
      <section>
        <div className="flex items-baseline justify-between mb-2.5">
          <h2 className="text-[17px] font-semibold tracking-[-0.3px]">Sales</h2>
          <Link href={sellTo} className="text-[14px] font-medium text-ra-brand-text">
            Record sale
          </Link>
        </div>
        <DateRangeFilter value={range} onChange={setRange} className="mb-3" />
        {filtered && inRange.data && shownSales.length > 0 && (
          <StatStrip
            className="mb-3"
            stats={[
              { label: "Sales", value: String(period.count) },
              { label: "Total", value: naira(period.total) },
              { label: "Still owed", value: naira(period.owed), tone: period.owed > 0 ? "danger" : undefined },
            ]}
          />
        )}
        {filtered && !inRange.data ? (
          <div className="rounded-[18px] bg-ra-card border border-ra-line h-[120px] animate-pulse" />
        ) : shownSales.length === 0 ? (
          <RecordsEmpty
            icon="shopping-bag"
            title={`No sales ${periodPhrase(range)}`}
            text={filtered ? "Try a different date range." : `Record a sale to keep ${c.name.split(" ")[0]}'s balance and history up to date.`}
            action={
              filtered ? (
                <Button size="sm" variant="secondary" onClick={() => setRange({ preset: "all" })}>
                  Show all time
                </Button>
              ) : (
                <ButtonLink href={sellTo} size="sm" variant="secondary">
                  Record sale
                </ButtonLink>
              )
            }
          />
        ) : (
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {shownSales.map((a) => (
              <ActivityRow key={a.id} a={a} showDay />
            ))}
          </ul>
        )}
      </section>

      </TwoColumn>

      {statement && (
        <StatementSheet
          kind="customer"
          person={c}
          ledger={statement}
          totalTrade={spent}
          owed={statement.closingBalance}
          periodLabel={filtered ? resolved.label : undefined}
          onClose={() => setStatement(null)}
        />
      )}

      {managing && (
        <Sheet title={c.name} onClose={() => setManaging(false)}>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden mb-3">
            <ManageRow href={`/app/customers/edit?id=${c.id}`} icon="edit-2" title="Edit customer" />
            <ManageRow onClick={openStatement} icon="printer" title={filtered ? `Print statement (${resolved.label})` : "Print statement"} subtitle="Every sale and payment, with the running balance" />
            <ManageRow href={`/app/debts/new?customer=${encodeURIComponent(c.name)}${c.phone ? `&phone=${encodeURIComponent(c.phone)}` : ""}`} icon="credit-card" title="Record debt" subtitle="Money owed that didn't come from a sale" />
          </ul>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden">
            <ManageRow
              icon="trash-2"
              title="Remove customer"
              danger
              onClick={() => {
                setManaging(false);
                setRemoving(true);
              }}
            />
          </ul>
        </Sheet>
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

function ActionTile({ href, onClick, icon, label, primary }: { href?: string; onClick?: () => void; icon: IconName; label: string; primary?: boolean }) {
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

function ManageRow({ href, onClick, icon, title, subtitle, danger }: { href?: string; onClick?: () => void; icon: IconName; title: string; subtitle?: string; danger?: boolean }) {
  const inner = (
    <>
      <span className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center shrink-0 ${danger ? "bg-ra-red-tint text-ra-red-text" : "bg-ra-paper-deep"}`}>
        <Icon name={icon} size={18} />
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-[15px] font-medium ${danger ? "text-ra-red-text" : ""}`}>{title}</span>
        {subtitle ? <span className="block text-[12.5px] text-ra-stone truncate">{subtitle}</span> : null}
      </span>
    </>
  );
  const cls = "w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[56px] text-left hover:bg-ra-wash";
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      {href ? (
        <Link href={href} className={cls}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={cls}>
          {inner}
        </button>
      )}
    </li>
  );
}
