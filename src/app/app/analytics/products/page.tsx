"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Button, Notice, inputClass } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { fetchAnalytics, rangeOptions, useRange, type TopProduct } from "@/lib/data/analytics";
import { useLoader } from "@/lib/data/useLoader";

type SortField = "quantity" | "revenue" | "profit";
const FIELD_LABEL: Record<SortField, string> = { quantity: "Quantity sold", revenue: "Revenue", profit: "Gross profit" };
const value = (p: TopProduct, f: SortField) => (f === "quantity" ? p.total_qty : f === "revenue" ? p.total_revenue : p.total_profit);
const whole = (n: number) => Number(n.toFixed(2)).toLocaleString("en-NG");

/** The phone's product analytics: every product's sales in the period, sortable, printable. */
export default function AnalyticsProductsPage() {
  const b = useBusiness();
  const isOwner = b.role === "owner";
  const [range] = useRange();
  const a = useLoader(isOwner && b.productsReady ? `analytics:${b.branch.id}:${range}` : null, () => fetchAnalytics(b.business.id, b.branch.id, range, b.products));
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search);
  const [field, setField] = useState<SortField>("quantity");
  const [desc, setDesc] = useState(true);

  const all = useMemo(() => a.data?.allProducts ?? [], [a.data]);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = term ? all.filter((p) => p.product_name.toLowerCase().includes(term)) : all;
    return [...list].sort((x, y) => (desc ? value(y, field) - value(x, field) : value(x, field) - value(y, field)));
  }, [all, q, field, desc]);
  const max = Math.max(0, ...all.map((p) => value(p, field)));
  const period = rangeOptions().find((o) => o.key === range)?.label ?? "";
  const totals = shown.reduce((t, p) => ({ qty: t.qty + p.total_qty, revenue: t.revenue + p.total_revenue, profit: t.profit + p.total_profit }), { qty: 0, revenue: 0, profit: 0 });

  const sortBy = (f: SortField) => {
    if (f === field) setDesc(!desc);
    else {
      setField(f);
      setDesc(true);
    }
  };

  const header = (
    <div className="flex items-center gap-3 mb-6 print:hidden">
      <Link href={`/app/analytics?range=${range}`} aria-label="Back to analytics" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
        <Icon name="arrow-left" size={22} />
      </Link>
      <div className="flex-1 min-w-0">
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">Products</h1>
        <p className="text-[14px] text-ra-stone">
          {period}
          {a.data ? ` · ${shown.length} ${shown.length === 1 ? "product" : "products"}` : ""}
        </p>
      </div>
      {a.data && shown.length > 0 && (
        <Button variant="secondary" icon="printer" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      )}
    </div>
  );

  if (!isOwner)
    return (
      <>
        {header}
        <Notice tone="info">Product performance and profit are for the owner only.</Notice>
      </>
    );

  return (
    <>
      {header}
      <div className="flex flex-wrap items-center gap-3 mb-5 print:hidden">
        <div className="relative w-full max-w-[360px]">
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" aria-label="Search products" className={`${inputClass} pl-11`} />
        </div>
        <div className="flex gap-1 p-1 rounded-[14px] bg-ra-paper-deep" role="group" aria-label="Sort by">
          {(["quantity", "revenue", "profit"] as SortField[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={field === f}
              onClick={() => sortBy(f)}
              className={`h-9 px-3 rounded-[11px] text-[13.5px] font-medium inline-flex items-center gap-1 ${field === f ? "bg-ra-card text-ra-ink shadow-[0_1px_2px_rgba(0,18,25,0.08)]" : "text-ra-graphite hover:text-ra-ink"}`}
            >
              {f === "quantity" ? "Quantity" : f === "revenue" ? "Revenue" : "Profit"}
              {field === f && <span aria-label={desc ? "highest first" : "lowest first"}>{desc ? "↓" : "↑"}</span>}
            </button>
          ))}
        </div>
      </div>

      {a.error && !a.data && <LoadError message="Couldn't load product figures." onRetry={a.reload} />}
      <SavedCopyNote at={a.savedAt} />
      {!a.data ? (
        !a.error && <p className="text-[14px] text-ra-stone">Working out your figures…</p>
      ) : (
        <>
          {/* On screen: ranked rows with a bar, as the phone. */}
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden print:hidden">
            {shown.length === 0 ? (
              <li className="px-4 py-6 text-[14px] text-ra-stone text-center">{search ? "No product matches that." : "No products yet."}</li>
            ) : (
              shown.map((p, i) => (
                <li key={p.product_id} className="flex items-start gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
                  <span className="w-7 text-center text-[14px] font-semibold text-ra-stone">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="flex justify-between gap-3">
                      <span className="text-[15px] truncate">{p.product_name}</span>
                      <span className="text-[15px] font-semibold ra-num shrink-0">{field === "quantity" ? `${whole(p.total_qty)} sold` : naira(value(p, field))}</span>
                    </span>
                    <span className="block h-1 rounded-full bg-ra-paper-deep mt-2 overflow-hidden">
                      <span className="block h-1 rounded-full bg-ra-brand" style={{ width: `${max > 0 ? (Math.max(0, value(p, field)) / max) * 100 : 0}%` }} />
                    </span>
                    <span className="block text-[12.5px] text-ra-stone mt-1.5">
                      {whole(p.total_qty)} sold · {naira(p.total_revenue)} revenue · {naira(p.total_profit)} profit
                    </span>
                  </span>
                </li>
              ))
            )}
          </ul>

          {/* Printed: the phone's product analysis report as a table. */}
          <div className="ra-receipt hidden print:block w-full text-[12px]">
            <h1 className="text-[18px] font-semibold">{b.business.name}</h1>
            <p>
              Product analysis · {b.branch.name} · {period}
            </p>
            <p className="mb-3">
              Sorted by {FIELD_LABEL[field]} ({desc ? "highest to lowest" : "lowest to highest"}){search.trim() ? ` · matching “${search.trim()}”` : ""}
            </p>
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-1 pr-2">#</th>
                  <th className="py-1 pr-2">Product</th>
                  <th className="py-1 pr-2 text-right">Qty sold</th>
                  <th className="py-1 pr-2 text-right">Revenue</th>
                  <th className="py-1 text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p, i) => (
                  <tr key={p.product_id} className="border-b">
                    <td className="py-1 pr-2">{i + 1}</td>
                    <td className="py-1 pr-2">{p.product_name}</td>
                    <td className="py-1 pr-2 text-right">{whole(p.total_qty)}</td>
                    <td className="py-1 pr-2 text-right">{naira(p.total_revenue)}</td>
                    <td className="py-1 text-right">{naira(p.total_profit)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="py-1.5" colSpan={2}>
                    {shown.length} products
                  </td>
                  <td className="py-1.5 pr-2 text-right">{whole(totals.qty)}</td>
                  <td className="py-1.5 pr-2 text-right">{naira(totals.revenue)}</td>
                  <td className="py-1.5 text-right">{naira(totals.profit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </>
  );
}
