"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput } from "@/components/app/fields";
import { useQueryParam } from "@/components/app/People";
import { EmptyRow, ListCard } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { count, dayOf, naira, parseAmount } from "@/lib/format";
import { branchStock, localDateString } from "@/lib/data/queries";
import { buildDamage, submitBatch } from "@/lib/data/save";
import { fetchMovements } from "@/lib/data/stockHistory";
import { useLoader } from "@/lib/data/useLoader";
import type { Product } from "@/lib/shared/types";

// The phone's damage reasons (record-damage.tsx), saved as written.
const REASONS = ["Expired / Spoilt", "Broken / Smashed", "Water / Moisture", "Pest / Infestation", "Factory defect", "Other"];
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDateString(d);
};

/** The phone's "Damaged goods": write off broken, spoilt or expired stock (owners and managers). */
export default function DamagePage() {
  const b = useBusiness();
  const id = useQueryParam("id");
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  // After recording, the product in the address no longer applies.
  const [ignoreParam, setIgnoreParam] = useState(false);
  const productId = picked ?? (ignoreParam ? null : (id ?? null));
  const product = productId ? b.products.find((p) => p.id === productId && !p.is_service) : undefined;

  const header = (
    <div className="flex items-center gap-3 mb-6">
      {product && (!id || ignoreParam) ? (
        <button type="button" onClick={() => setPicked(null)} aria-label="Back" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </button>
      ) : (
        <Link href="/app/stock" aria-label="Back to stock" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
      )}
      <div className="min-w-0">
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">Damaged goods</h1>
        <p className="text-[14px] text-ra-stone truncate">{product ? product.name : "Broken, spoilt or expired stock"}</p>
      </div>
    </div>
  );

  if (!b.canManageStock)
    return (
      <>
        {header}
        <Notice tone="info">Only owners and managers can record damaged stock.</Notice>
      </>
    );
  if (id === undefined) return header;
  return (
    <>
      {header}
      {product ? (
        <DamageForm
          key={product.id}
          product={product}
          onDone={() => {
            setPicked(null);
            setIgnoreParam(true);
            router.replace("/app/stock/damage");
          }}
        />
      ) : (
        <Overview onPick={setPicked} />
      )}
    </>
  );
}

function Overview({ onPick }: { onPick: (id: string) => void }) {
  const b = useBusiness();
  const [query, setQuery] = useState("");
  const damage = useLoader(b.productsReady ? `damage:${b.branch.id}` : null, () =>
    fetchMovements({ businessId: b.business.id, branchId: b.branch.id, includeCosts: b.includeCosts, products: b.products, type: "damage" }),
  );
  const list = useMemo(() => damage.data ?? [], [damage.data]);
  const stats = useMemo(() => {
    const tally = new Map<string, number>();
    for (const m of list) {
      const cause = (m.notes ?? "").split(" · ")[0] || "Incident";
      tally.set(cause, (tally.get(cause) ?? 0) + 1);
    }
    const top = [...tally.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] ?? "None";
    return {
      loss: list.reduce((s, m) => s + Number(m.total_cost ?? 0), 0),
      qty: list.reduce((s, m) => s + m.quantity, 0),
      incidents: list.length,
      top: top.split(" / ")[0],
    };
  }, [list]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return b.products.filter((p) => !p.is_service && (!q || p.name.toLowerCase().includes(q) || p.barcode === query.trim())).slice(0, 40);
  }, [b.products, query]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6 items-start">
      <div className="min-w-0">
        <div className="rounded-[22px] bg-ra-paper-deep p-5 mb-5">
          <p className="text-[13.5px] font-medium text-ra-graphite">Written off</p>
          <p className="text-[34px] font-semibold tracking-[-1px] ra-num">{naira(stats.loss)}</p>
          <p className="text-[14px] text-ra-stone">{stats.incidents > 0 ? `${count(stats.qty)} items lost in ${b.branch.name}` : "Nothing damaged yet. Good."}</p>
          {stats.incidents > 0 && (
            <div className="grid grid-cols-3 gap-2 mt-3">
              {[
                { label: "Incidents", value: String(stats.incidents) },
                { label: "Items", value: count(stats.qty) },
                { label: "Top cause", value: stats.top },
              ].map((s) => (
                <div key={s.label} className="rounded-[14px] bg-ra-card px-3 py-2.5">
                  <p className="text-[12px] text-ra-stone">{s.label}</p>
                  <p className="text-[15px] font-semibold truncate">{s.value}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <h2 className="text-[17px] font-semibold tracking-[-0.3px] mb-2.5">Record damage</h2>
        <div className="relative mb-3">
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search product or barcode" aria-label="Search products" className={`${inputClass} pl-11`} />
        </div>
        <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
          {results.length === 0 ? (
            <li className="px-4 py-6 text-[14px] text-ra-stone text-center">No products found. Only physical stock can be written off.</li>
          ) : (
            results.map((p) => {
              const s = branchStock(p, b.branch.id);
              return (
                <li key={p.id} className="border-b border-ra-line-soft last:border-0">
                  <button type="button" onClick={() => onPick(p.id)} disabled={s <= 0} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-ra-wash disabled:opacity-50 disabled:hover:bg-transparent">
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium truncate">{p.name}</span>
                      <span className={`block text-[13px] ra-num ${s <= 0 ? "text-ra-red-text" : "text-ra-stone"}`}>{s <= 0 ? "Out of stock" : `${count(s)} ${p.unit} in stock`}</span>
                    </span>
                    <Icon name="chevron-right" size={18} className="text-ra-pebble" />
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>

      <ListCard
        title="Recent"
        action={
          <Link href="/app/stock/history?type=damage" className="text-[14px] font-medium text-ra-brand-text">
            Stock history
          </Link>
        }
        empty={list.length === 0 ? <EmptyRow text={damage.data ? "No damaged stock recorded." : "Loading…"} /> : undefined}
      >
        {list.slice(0, 5).map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-4 py-3 border-b border-ra-line-soft last:border-0">
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-medium truncate">{m.product_name}</span>
              <span className="block text-[13px] text-ra-stone truncate">
                {dayOf(m.created_at)} · {((m.notes ?? "").split(" · ")[0] || "Damage").split(" / ")[0]}
              </span>
            </span>
            <span className="text-right">
              <span className="block text-[15px] font-semibold ra-num text-ra-red-text">
                −{count(m.quantity)} {m.unit}
              </span>
              {m.total_cost ? <span className="block text-[12.5px] text-ra-stone ra-num">{naira(m.total_cost)}</span> : null}
            </span>
          </li>
        ))}
      </ListCard>
    </div>
  );
}

function DamageForm({ product, onDone }: { product: Product; onDone: () => void }) {
  const b = useBusiness();
  const current = branchStock(product, b.branch.id);
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState("Broken / Smashed");
  const [notes, setNotes] = useState("");
  const [cost, setCost] = useState(Number(product.cost_price ?? 0) > 0 ? String(product.cost_price) : "");
  const [deduct, setDeduct] = useState(true);
  const [date, setDate] = useState(localDateString());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = parseAmount(qty);
  const unitCost = parseAmount(cost);
  const loss = Number((n * unitCost).toFixed(2));
  const remaining = Number((current - n).toFixed(2));

  const check = () => {
    setError(null);
    if (n <= 0) return setError("Enter a valid quantity of damaged goods.");
    if (current <= 0) return setError(`There is currently 0 ${product.unit} of ${product.name} in this branch.`);
    if (n > current) return setError(`You cannot record ${count(n)} ${product.unit} as damaged because only ${count(current)} ${product.unit} is on hand in this branch.`);
    setConfirming(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      await submitBatch(
        buildDamage({ businessId: b.business.id, branchId: b.branch.id, userId: b.userId, product, quantity: n, unitCost, reason, notes, deductFromProfit: deduct, date }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      void b.reloadProducts();
      setConfirming(false);
      onDone();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The damage couldn't be recorded. Nothing was changed; try again."));
      setBusy(false);
      setConfirming(false);
    }
  };

  const chip = (active: boolean) =>
    `h-9 px-3.5 rounded-full text-[13.5px] font-medium border ${active ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "border-ra-line text-ra-graphite hover:bg-ra-wash"}`;

  return (
    <div className="max-w-[640px] flex flex-col gap-5">
      <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
        <h2 className="text-[16px] font-semibold mb-3">How many were damaged?</h2>
        <div className="flex items-end gap-3">
          <Field id="dq" label={`Quantity (${product.unit})`} className="mb-0 flex-1">
            <input id="dq" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} autoFocus />
          </Field>
          <button type="button" className={`${chip(n === current)} mb-1.5`} onClick={() => setQty(String(Number(current.toFixed(2))))}>
            All {count(current)}
          </button>
        </div>
        <p className="text-[13px] text-ra-stone mt-2">
          {count(current)} {product.unit} in stock now{n > 0 && n <= current ? ` · ${count(remaining)} left after this` : ""}.
        </p>
      </section>

      <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
        <h2 className="text-[16px] font-semibold mb-3">What happened?</h2>
        <div className="flex flex-wrap gap-2 mb-4" role="radiogroup" aria-label="Reason">
          {REASONS.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} className={chip(reason === r)} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <Field id="dn" label="Note (optional)" className="mb-0">
          <input id="dn" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="e.g. Carton crushed in transit" className={inputClass} />
        </Field>
      </section>

      <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
        <h2 className="text-[16px] font-semibold mb-3">Loss</h2>
        <div className="flex items-end justify-between gap-3">
          <Field id="dc" label={`Cost price per ${product.unit}`} className="mb-0 flex-1 max-w-[260px]">
            <MoneyInput id="dc" value={cost} onChange={setCost} />
          </Field>
          <div className="text-right mb-1.5">
            <p className="text-[20px] font-semibold ra-num text-ra-red-text">{naira(loss)}</p>
            <p className="text-[12.5px] text-ra-stone ra-num">
              {count(n)} {product.unit} × {naira(unitCost)}
            </p>
          </div>
        </div>
        <label className="flex items-start gap-2.5 mt-4 cursor-pointer">
          <input type="checkbox" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--ra-brand)]" />
          <span>
            <span className="block text-[14.5px] font-medium">Take it off profit</span>
            <span className="block text-[13px] text-ra-stone">Records the loss as a damaged-goods expense, so the day&apos;s profit reflects it.</span>
          </span>
        </label>
      </section>

      <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
        <h2 className="text-[16px] font-semibold mb-3">When</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={chip(date === localDateString())} onClick={() => setDate(localDateString())}>
            Today
          </button>
          <button type="button" className={chip(date === yesterday())} onClick={() => setDate(yesterday())}>
            Yesterday
          </button>
          <input type="date" aria-label="Date" value={date} max={localDateString()} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${inputClass} max-w-[190px] min-h-9 h-9`} />
        </div>
      </section>

      {error && <Notice tone="danger">{error}</Notice>}
      <Button variant="danger" size="lg" full disabled={n <= 0 || n > current} onClick={check}>
        Record {count(n)} {product.unit} as damaged
      </Button>

      {confirming && (
        <Sheet title="Record damaged stock?" onClose={() => setConfirming(false)}>
          <ul className="text-[15px] text-ra-graphite mb-5 flex flex-col gap-1.5 list-disc pl-5">
            <li>{`${count(n)} ${product.unit} of ${product.name} will be recorded as damaged (${reason}).`}</li>
            <li>{`Stock here goes down to ${count(remaining)} ${product.unit}.`}</li>
            {deduct && loss > 0 && <li>{`${naira(loss)} is taken off profit as a damaged-goods expense.`}</li>}
          </ul>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="danger" full loading={busy} onClick={save}>
              Record
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
