"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { EmptyRow, LoadError, SavedCopyNote } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Badge, ButtonLink, inputClass } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { fetchCustomersWithStats, type CustomerWithStats } from "@/lib/data/people";
import { overlayPeople } from "@/lib/data/overlay";
import { useLoader } from "@/lib/data/useLoader";
import { useOutbox } from "@/lib/data/outbox";

const shortDay = (iso: string) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short" }).format(new Date(iso));

/** The phone's Customers screen: everyone you sell to, what they've spent and what they owe. */
export default function CustomersPage() {
  const b = useBusiness();
  const list = useLoader(`customers-stats:${b.business.id}`, () => fetchCustomersWithStats(b.business.id));
  const outbox = useOutbox();
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "owing">("all");

  const people = useMemo(
    () =>
      overlayPeople<CustomerWithStats>(
        list.data ?? [],
        outbox.items.filter((i) => i.status === "pending" && i.businessId === b.business.id),
        "customer",
        { business_id: b.business.id, is_active: true, created_at: "", updated_at: "", total_spent: 0, total_transactions: 0, outstanding_debt: 0 },
      ),
    [list.data, outbox.items, b.business.id],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter(
      (c) => (view === "all" || c.outstanding_debt > 0) && (!q || c.name.toLowerCase().includes(q) || c.phone?.replace(/\s/g, "").includes(q.replace(/\s/g, ""))),
    );
  }, [people, query, view]);
  const owed = people.reduce((s, c) => s + c.outstanding_debt, 0);
  const owing = people.filter((c) => c.outstanding_debt > 0).length;

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle={list.data ? `${people.length} ${people.length === 1 ? "customer" : "customers"} · ${naira(owed)} owed by ${owing}` : "Contacts, purchases and balances"}
        actions={
          <ButtonLink href="/app/customers/edit" icon="plus">
            Add customer
          </ButtonLink>
        }
      />
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1 max-w-[420px]">
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or phone" aria-label="Search customers" className={`${inputClass} pl-11`} />
        </div>
        <div className="sm:w-[260px]">
          <Segmented
            label="Show"
            value={view}
            onChange={setView}
            options={[
              { value: "all", label: "All" },
              { value: "owing", label: "Owing" },
            ]}
          />
        </div>
      </div>
      {list.error && <LoadError message="Couldn't load customers." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />
      {!list.data && !list.error ? (
        <p className="text-[14px] text-ra-stone">Loading customers…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-[18px] bg-ra-card border border-ra-line">
          <EmptyRow text={people.length === 0 ? "No customers yet. They're added when you record a sale with a customer's name, or here." : "No customer matches that."} />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/app/customers/view?id=${c.id}`} className="block rounded-[18px] bg-ra-card border border-ra-line p-4 hover:border-ra-line-strong transition-colors">
                <span className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-ra-brand-tint text-ra-brand-text text-[14px] font-semibold inline-flex items-center justify-center shrink-0">
                    {c.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15.5px] font-semibold truncate">{c.name}</span>
                    <span className="block text-[13px] text-ra-stone truncate">{c.phone || "No phone number"}</span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-[15px] font-semibold ra-num">{naira(c.total_spent)}</span>
                    <span className="block text-[11.5px] text-ra-stone">total spent</span>
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5 mt-3">
                  {c.pending ? <Badge tone="warning">Not synced</Badge> : null}
                  <Badge tone="neutral">
                    {c.total_transactions} {c.total_transactions === 1 ? "order" : "orders"}
                  </Badge>
                  {c.last_purchase ? <Badge tone="neutral">Last: {shortDay(c.last_purchase)}</Badge> : null}
                  {c.outstanding_debt > 0 ? <Badge tone="danger">Owes {naira(c.outstanding_debt)}</Badge> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
