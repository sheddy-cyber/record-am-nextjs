"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { SupplierTabs } from "@/components/app/People";
import { EmptyRow, LoadError, SavedCopyNote } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Badge, ButtonLink, Notice, inputClass } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { fetchSuppliersWithStats, type SupplierWithStats } from "@/lib/data/people";
import { overlayPeople } from "@/lib/data/overlay";
import { useLoader } from "@/lib/data/useLoader";
import { useOutbox } from "@/lib/data/outbox";

const shortDay = (iso: string) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short" }).format(new Date(iso));

/** The phone's Suppliers screen: who you buy from, how much, and what you still owe them. */
export default function SuppliersPage() {
  const b = useBusiness();
  const list = useLoader(b.includeCosts ? `suppliers-stats:${b.business.id}` : null, () => fetchSuppliersWithStats(b.business.id));
  const outbox = useOutbox();
  const [query, setQuery] = useState("");

  const people = useMemo(
    () =>
      overlayPeople<SupplierWithStats>(
        list.data ?? [],
        outbox.items.filter((i) => i.status === "pending" && i.businessId === b.business.id),
        "supplier",
        { business_id: b.business.id, is_active: true, created_at: "", updated_at: "", total_purchased: 0, purchase_count: 0, outstanding: 0 },
      ),
    [list.data, outbox.items, b.business.id],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter((s) => !q || s.name.toLowerCase().includes(q) || s.phone?.replace(/\s/g, "").includes(q.replace(/\s/g, "")));
  }, [people, query]);
  const owed = people.reduce((s, x) => s + x.outstanding, 0);

  if (!b.includeCosts)
    return (
      <>
        <PageHeader title="Suppliers" />
        <Notice tone="info">Suppliers and purchases are for the owner and managers of this business.</Notice>
      </>
    );

  return (
    <>
      <PageHeader
        title="Suppliers"
        subtitle={list.data ? `${people.length} ${people.length === 1 ? "supplier" : "suppliers"} · you owe ${naira(owed)}` : "Who you buy from and what you owe"}
        actions={
          b.canManageStock ? (
            <ButtonLink href="/app/suppliers/edit" icon="plus">
              Add supplier
            </ButtonLink>
          ) : undefined
        }
      />
      <SupplierTabs active="suppliers" />
      <div className="relative max-w-[420px] mb-5">
        <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or phone" aria-label="Search suppliers" className={`${inputClass} pl-11`} />
      </div>
      {list.error && <LoadError message="Couldn't load suppliers." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />
      {!list.data && !list.error ? (
        <p className="text-[14px] text-ra-stone">Loading suppliers…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-[18px] bg-ra-card border border-ra-line">
          <EmptyRow text={people.length === 0 ? "No suppliers yet. Add the people and companies you buy goods from." : "No supplier matches that."} />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <li key={s.id}>
              <Link href={`/app/suppliers/view?id=${s.id}`} className="block rounded-[18px] bg-ra-card border border-ra-line p-4 hover:border-ra-line-strong transition-colors">
                <span className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-[12px] bg-ra-blue-tint text-ra-blue-text inline-flex items-center justify-center shrink-0">
                    <Icon name="truck" size={20} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15.5px] font-semibold truncate">{s.name}</span>
                    <span className="block text-[13px] text-ra-stone truncate">{s.phone || "No phone number"}</span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-[15px] font-semibold ra-num">{naira(s.total_purchased)}</span>
                    <span className="block text-[11.5px] text-ra-stone">bought</span>
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5 mt-3">
                  {s.pending ? <Badge tone="warning">Not synced</Badge> : null}
                  <Badge tone="neutral">
                    {s.purchase_count} goods {s.purchase_count === 1 ? "record" : "records"}
                  </Badge>
                  {s.last_purchase ? <Badge tone="neutral">Last: {shortDay(s.last_purchase)}</Badge> : null}
                  {s.outstanding > 0 ? <Badge tone="danger">You owe {naira(s.outstanding)}</Badge> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
