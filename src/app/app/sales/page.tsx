"use client";

import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { ActivityRow, EmptyRow, ListCard, LoadError } from "@/components/app/records";
import { ButtonLink } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { fetchActivities } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";

const RANGES = [
  { key: "today", label: "Today", days: 0 },
  { key: "yesterday", label: "Yesterday", days: 1 },
  { key: "week", label: "Last 7 days", days: 6 },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

function rangeDates(key: RangeKey) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date();
  to.setHours(23, 59, 59, 999);
  if (key === "yesterday") {
    from.setDate(from.getDate() - 1);
    to.setDate(to.getDate() - 1);
  } else if (key === "week") from.setDate(from.getDate() - 6);
  return { from, to };
}

export default function SalesPage() {
  const b = useBusiness();
  const [range, setRange] = useState<RangeKey>("today");
  const list = useLoader(`activity:${b.branch.id}:${range}:${b.includeCosts}`, () => {
    const { from, to } = rangeDates(range);
    return fetchActivities(b.business.id, b.branch.id, { from, to, limit: 200, includeCosts: b.includeCosts });
  });
  const totals = useMemo(() => {
    const rows = list.data ?? [];
    return {
      received: rows.reduce((s, a) => s + Number(a.amount_paid ?? 0), 0),
      owed: rows.filter((a) => a.kind === "sale").reduce((s, a) => s + Number(a.amount_owed ?? 0), 0),
      sales: rows.filter((a) => a.kind === "sale").length,
    };
  }, [list.data]);

  return (
    <>
      <PageHeader
        title="Sales"
        subtitle={`${b.branch.name}`}
        actions={
          <ButtonLink href="/app/sales/new" icon="plus">
            New sale
          </ButtonLink>
        }
      />
      <div role="tablist" aria-label="Period" className="inline-flex p-1 rounded-[14px] bg-ra-paper-deep mb-5">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            role="tab"
            aria-selected={range === r.key}
            onClick={() => setRange(r.key)}
            className={`px-4 h-9 rounded-[11px] text-[14px] font-medium ${range === r.key ? "bg-ra-card text-ra-ink shadow-[0_1px_2px_rgba(0,18,25,0.08)]" : "text-ra-graphite"}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      {list.error && <LoadError message="Couldn't load sales." onRetry={list.reload} />}
      <div className="grid grid-cols-3 gap-2.5 mb-5">
        <Figure label="Received" value={list.data ? naira(totals.received) : null} />
        <Figure label="Sales" value={list.data ? String(totals.sales) : null} />
        <Figure label="Owed" value={list.data ? naira(totals.owed) : null} red={totals.owed > 0} />
      </div>
      <ListCard title="Sales and debt payments" empty={list.data && list.data.length === 0 ? <EmptyRow text="Nothing recorded in this period." /> : undefined}>
        {(list.data ?? []).map((a) => (
          <ActivityRow key={`${a.kind}-${a.id}`} a={a} showDay={range === "week"} />
        ))}
      </ListCard>
    </>
  );
}

function Figure({ label, value, red }: { label: string; value: string | null; red?: boolean }) {
  return (
    <div className="rounded-[18px] bg-ra-paper-deep p-3.5">
      <p className="text-[12.5px] font-medium text-ra-stone">{label}</p>
      {value === null ? (
        <span className="block mt-1 w-16 h-5 rounded bg-ra-line animate-pulse" />
      ) : (
        <p className={`text-[18px] font-semibold tracking-[-0.3px] ra-num mt-0.5 ${red ? "text-ra-red-text" : ""}`}>{value}</p>
      )}
    </div>
  );
}
