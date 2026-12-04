"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Badge, Button, ButtonLink, inputClass, type BadgeTone } from "@/components/ra/ui";
import { count, naira } from "@/lib/format";
import { localDateString } from "@/lib/data/queries";
import { fetchMovements, type Movement } from "@/lib/data/stockHistory";
import { useLoader } from "@/lib/data/useLoader";
import { cleanSaleNotes, readAltUnitNote } from "@/lib/shared/records";

// The phone's movement kinds (stock-history MOVEMENT_CONFIG).
const KIND: Record<string, { label: string; tone: BadgeTone; icon: IconName; sign: string }> = {
  stock_in: { label: "Stock in", tone: "success", icon: "arrow-left", sign: "+" },
  stock_out: { label: "Stock out", tone: "danger", icon: "arrow-right", sign: "-" },
  adjustment: { label: "Adjustment", tone: "brand", icon: "sliders", sign: "±" },
  transfer: { label: "Transfer", tone: "warning", icon: "refresh-cw", sign: "±" },
  damage: { label: "Damaged", tone: "danger", icon: "x", sign: "-" },
  wastage: { label: "Wastage", tone: "warning", icon: "trash", sign: "-" },
};
const OUT = ["stock_out", "damage", "wastage"];
const FILTERS = [
  { key: "all", label: "All" },
  { key: "stock_in", label: "Stock in" },
  { key: "stock_out", label: "Stock out" },
  { key: "damage", label: "Damaged" },
  { key: "adjustment", label: "Adjustment" },
];
type Period = "all" | "today" | "7" | "30" | "custom";
const PERIODS: { key: Period; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "today", label: "Today" },
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "custom", label: "Custom range" },
];
const parseDay = (d: string, end = false) => {
  const [y, m, day] = d.split("-").map(Number);
  return end ? new Date(y, m - 1, day, 23, 59, 59, 999) : new Date(y, m - 1, day);
};
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return localDateString(d);
};
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** The phone's Stock History: every stock movement in this branch, filtered by period, kind and search; printable. */
export default function StockHistoryPage() {
  const b = useBusiness();
  const canExport = b.includeCosts; // owners, managers and auditors (stock-history.export)
  const [period, setPeriod] = useState<Period>("all");
  const [start, setStart] = useState(daysAgo(29));
  const [end, setEnd] = useState(localDateString());
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("type");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t && FILTERS.some((f) => f.key === t)) setFilter(t);
  }, []);

  const range = useMemo(() => {
    const today = localDateString();
    switch (period) {
      case "today":
        return { from: parseDay(today), to: parseDay(today, true), label: "Today" };
      case "7":
        return { from: parseDay(daysAgo(6)), to: parseDay(today, true), label: "Last 7 days" };
      case "30":
        return { from: parseDay(daysAgo(29)), to: parseDay(today, true), label: "Last 30 days" };
      case "custom": {
        const [a, z] = start <= end ? [start, end] : [end, start];
        const fmt = (d: string) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(parseDay(d));
        return { from: parseDay(a), to: parseDay(z, true), label: a === z ? fmt(a) : `${fmt(a)} – ${fmt(z)}` };
      }
      default:
        return { from: undefined, to: undefined, label: "All time" };
    }
  }, [period, start, end]);

  const data = useLoader(b.productsReady ? `movements:${b.branch.id}:${b.includeCosts}:${period}:${period === "custom" ? `${start}:${end}` : ""}` : null, () =>
    fetchMovements({ businessId: b.business.id, branchId: b.branch.id, includeCosts: b.includeCosts, products: b.products, from: range.from, to: range.to }),
  );

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.data ?? []).filter(
      (m) => (filter === "all" || m.type === filter) && (!q || m.product_name.toLowerCase().includes(q) || (m.reference ?? "").toLowerCase().includes(q)),
    );
  }, [data.data, filter, search]);
  const totalIn = shown.filter((m) => m.type === "stock_in").reduce((s, m) => s + m.quantity, 0);
  const totalOut = shown.filter((m) => OUT.includes(m.type)).reduce((s, m) => s + m.quantity, 0);
  const unitOf = (m: Movement) => readAltUnitNote(m.notes, m.unit);

  const chip = (active: boolean) =>
    `shrink-0 h-9 px-3.5 rounded-full text-[13.5px] font-medium border ${active ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "bg-ra-card border-ra-line text-ra-graphite hover:bg-ra-wash"}`;

  return (
    <>
      <div className="flex items-center gap-3 mb-6 print:hidden">
        <Link href="/app/stock" aria-label="Back to stock" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">Stock history</h1>
          <p className="text-[14px] text-ra-stone">
            {range.label}
            {data.data ? ` · ${shown.length} ${shown.length === 1 ? "movement" : "movements"} shown` : ""}
          </p>
        </div>
        {canExport && shown.length > 0 && (
          <Button variant="secondary" icon="printer" onClick={() => window.print()}>
            Print
          </Button>
        )}
      </div>

      <div className="print:hidden">
        <div className="ra-no-scrollbar flex gap-2 overflow-x-auto pb-1 mb-3 -mx-1 px-1" role="radiogroup" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={period === p.key} className={chip(period === p.key)} onClick={() => setPeriod(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <div className="flex flex-wrap items-center gap-2 mb-3 text-[14px] text-ra-graphite">
            <input type="date" aria-label="From" value={start} max={localDateString()} onChange={(e) => e.target.value && setStart(e.target.value)} className={`${inputClass} max-w-[190px]`} />
            to
            <input type="date" aria-label="To" value={end} max={localDateString()} onChange={(e) => e.target.value && setEnd(e.target.value)} className={`${inputClass} max-w-[190px]`} />
          </div>
        )}
        <div className="flex flex-col lg:flex-row gap-3 mb-4">
          <div className="relative w-full lg:max-w-[360px]">
            <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product or reference" aria-label="Search movements" className={`${inputClass} pl-11`} />
          </div>
          <div className="ra-no-scrollbar flex gap-2 overflow-x-auto" role="radiogroup" aria-label="Kind">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" role="radio" aria-checked={filter === f.key} className={chip(filter === f.key)} onClick={() => setFilter(f.key)}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 max-w-[420px] mb-4">
          <div className="rounded-[14px] bg-ra-paper-deep px-3 py-2.5">
            <p className="text-[12px] text-ra-stone">Received</p>
            <p className="text-[16px] font-semibold ra-num text-ra-green-text">+{count(totalIn)}</p>
          </div>
          <div className="rounded-[14px] bg-ra-paper-deep px-3 py-2.5">
            <p className="text-[12px] text-ra-stone">Issued</p>
            <p className="text-[16px] font-semibold ra-num text-ra-red-text">-{count(totalOut)}</p>
          </div>
        </div>
        {filter === "damage" && b.canManageStock && (
          <ButtonLink href="/app/stock/damage" variant="secondary" size="sm" icon="plus" className="mb-4">
            Record damaged goods
          </ButtonLink>
        )}

        {data.error && !data.data && <LoadError message="Couldn't load stock history." onRetry={data.reload} />}
        <SavedCopyNote at={data.savedAt} />
        {!data.data ? (
          !data.error && <p className="text-[14px] text-ra-stone">Loading stock history…</p>
        ) : (
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {shown.length === 0 ? (
              <li className="px-4 py-8 text-center">
                <p className="text-[15px] font-medium">{filter === "damage" ? "No damaged goods recorded" : "No movements found"}</p>
                <p className="text-[13.5px] text-ra-stone mt-1">
                  {filter === "damage"
                    ? "No damaged or spoiled stock has been logged for this period."
                    : period === "all" && !search && filter === "all"
                      ? "Stock activity will appear here as you record sales and stock changes."
                      : "Try another period, kind or search."}
                </p>
              </li>
            ) : (
              shown.map((m) => {
                const k = KIND[m.type] ?? KIND.adjustment;
                const note = cleanSaleNotes(m.notes);
                return (
                  <li key={m.id} className="flex items-start gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
                    <span
                      className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center shrink-0 ${
                        m.type === "stock_in" ? "bg-ra-green-tint text-ra-green-text" : OUT.includes(m.type) ? "bg-ra-red-tint text-ra-red-text" : "bg-ra-paper-deep text-ra-graphite"
                      }`}
                    >
                      <Icon name={k.icon} size={17} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium truncate">{m.product_name}</span>
                      <span className="block text-[12.5px] text-ra-stone">{when(m.created_at)}</span>
                      {m.reference ? <span className="block text-[12.5px] text-ra-stone truncate">Ref: {m.reference}</span> : null}
                      {note ? <span className="block text-[12.5px] text-ra-graphite truncate">{note}</span> : null}
                    </span>
                    <span className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className={`text-[15px] font-semibold ra-num ${m.type === "stock_in" ? "text-ra-green-text" : OUT.includes(m.type) ? "text-ra-red-text" : ""}`}>
                        {k.sign}
                        {count(m.quantity)} {unitOf(m)}
                      </span>
                      {m.type !== "stock_in" && m.type !== "stock_out" ? <Badge tone={k.tone}>{k.label}</Badge> : null}
                      {b.includeCosts && Number(m.total_cost ?? 0) > 0 ? <span className="text-[12.5px] text-ra-stone ra-num">{naira(m.total_cost)}</span> : null}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>

      {/* Printed: the phone's stock activity list. */}
      {canExport && (
        <div className="ra-receipt hidden print:block w-full text-[12px]">
          <h1 className="text-[18px] font-semibold">{b.business.name}</h1>
          <p>
            {filter === "stock_in" ? "Purchase and stock in list" : "Stock activity list"} · {b.branch.name} · {range.label}
          </p>
          <p className="mb-3">
            Received {count(totalIn)} · Issued {count(totalOut)}
            {search.trim() ? ` · matching “${search.trim()}”` : ""}
          </p>
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left border-b">
                <th className="py-1 pr-2">Date</th>
                <th className="py-1 pr-2">Product</th>
                <th className="py-1 pr-2">Kind</th>
                <th className="py-1 pr-2 text-right">Qty</th>
                <th className="py-1 pr-2">Reference</th>
                <th className="py-1 text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.id} className="border-b">
                  <td className="py-1 pr-2 whitespace-nowrap">{when(m.created_at)}</td>
                  <td className="py-1 pr-2">{m.product_name}</td>
                  <td className="py-1 pr-2">{(KIND[m.type] ?? KIND.adjustment).label}</td>
                  <td className="py-1 pr-2 text-right whitespace-nowrap">
                    {(KIND[m.type] ?? KIND.adjustment).sign}
                    {count(m.quantity)} {unitOf(m)}
                  </td>
                  <td className="py-1 pr-2">{m.reference ?? ""}</td>
                  <td className="py-1 text-right">{Number(m.total_cost ?? 0) > 0 ? naira(m.total_cost) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
