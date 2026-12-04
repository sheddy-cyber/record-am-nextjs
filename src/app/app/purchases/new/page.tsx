"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput } from "@/components/app/fields";
import { LoadError } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { count, naira, parseAmount } from "@/lib/format";
import { useOutbox } from "@/lib/data/outbox";
import { fetchPurchase, type PurchaseRecord } from "@/lib/data/purchases";
import { branchStock, fetchSuppliers, localDateString } from "@/lib/data/queries";
import { buildPurchaseDelete, buildPurchaseSave, purchaseTotals, submitBatch, type PurchaseLineInput } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { Product } from "@/lib/shared/types";

interface Line {
  key: string;
  product?: Pick<Product, "id" | "name" | "unit" | "is_service">;
  newName?: string;
  newUnit: string;
  newPrice: string;
  quantity: string;
  cost: string;
}

const UNITS = ["piece", "pack", "carton", "bag", "kg", "litre", "crate", "bottle", "dozen", "roll", "set", "box"];
const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDateString(d);
};

/** The phone's record-purchase screen: goods bought from a supplier, what they cost and what was paid. */
export default function RecordPurchasePage() {
  const b = useBusiness();
  const router = useRouter();
  const outbox = useOutbox();
  const [params, setParams] = useState<{ edit: string | null; supplier: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setParams({ edit: q.get("edit"), supplier: q.get("supplier") });
  }, []);
  const editId = params?.edit ?? null;
  const suppliers = useLoader(b.canManageStock ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  const server = useLoader(editId && b.canManageStock ? `purchase:${editId}` : null, () => fetchPurchase(editId!, b.business.id));
  /** An unsynced copy on this device wins over the server's. */
  const waiting = useMemo(
    () => (editId ? outbox.items.filter((i) => i.status === "pending" && i.meta?.purchase?.row.id === editId).at(-1)?.meta?.purchase : undefined),
    [editId, outbox.items],
  );
  const existing: PurchaseRecord | null | undefined = waiting ? (waiting.removed ? null : waiting.row) : server.data;

  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [supplierName, setSupplierName] = useState("");
  const [date, setDate] = useState(localDateString());
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState("");
  const [notes, setNotes] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // "Record goods" from a supplier's page fills them in.
  useEffect(() => {
    if (!params?.supplier || !suppliers.data || supplierName) return;
    const s = suppliers.data.find((x) => x.id === params.supplier);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (s) setSupplierName(s.name);
  }, [params, suppliers.data, supplierName]);

  // Edit: fill the form once from the record.
  useEffect(() => {
    if (!existing || loadedFor === existing.id) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadedFor(existing.id);
    setSupplierName(existing.supplier_name ?? "");
    setDate(existing.purchase_date || localDateString(new Date(existing.created_at)));
    setDiscount(Number(existing.discount_amount) > 0 ? String(existing.discount_amount) : "");
    setPaid(Number(existing.amount_paid) >= Number(existing.total_amount) ? "" : String(existing.amount_paid ?? 0));
    setNotes(existing.notes ?? "");
    setLines(
      existing.items.map((i) => {
        const p = b.products.find((x) => x.id === i.product_id);
        return {
          key: crypto.randomUUID(),
          product: p ?? { id: i.product_id, name: i.product_name, unit: i.unit, is_service: false },
          newUnit: "piece",
          newPrice: "",
          quantity: String(i.quantity),
          cost: String(i.unit_cost),
        };
      }),
    );
  }, [existing, loadedFor, b.products]);

  const products = useMemo(() => b.products.filter((p) => p.is_active), [b.products]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? products.filter((p) => p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode === query.trim()) : products;
    return list.slice(0, 60);
  }, [query, products]);
  const exact = products.some((p) => tidy(p.name).toLowerCase() === tidy(query).toLowerCase());

  const input: PurchaseLineInput[] = lines.map((l) => ({
    product: l.product,
    newProduct: l.product ? undefined : { name: l.newName ?? "", unit: l.newUnit, selling_price: parseAmount(l.newPrice) },
    quantity: parseAmount(l.quantity),
    unitCost: parseAmount(l.cost),
  }));
  const before = purchaseTotals(input, parseAmount(discount), 0);
  const totals = purchaseTotals(input, parseAmount(discount), paid.trim() === "" ? before.totalAmount : parseAmount(paid));

  const add = (p: Product) => {
    setError(null);
    setLines((ls) => {
      const there = ls.find((l) => l.product?.id === p.id);
      if (there) return ls.map((l) => (l === there ? { ...l, quantity: String(parseAmount(l.quantity) + 1) } : l));
      return [...ls, { key: crypto.randomUUID(), product: p, newUnit: "piece", newPrice: "", quantity: "1", cost: Number(p.cost_price ?? 0) > 0 ? String(p.cost_price) : "" }];
    });
  };
  const addNew = () => {
    const name = tidy(query);
    if (!name) return;
    setLines((ls) => [...ls, { key: crypto.randomUUID(), newName: name, newUnit: "piece", newPrice: "", quantity: "1", cost: "" }]);
    setQuery("");
  };
  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const backTo = existing?.supplier_id ? `/app/suppliers/view?id=${existing.supplier_id}` : params?.supplier ? `/app/suppliers/view?id=${params.supplier}` : "/app/purchases";
  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };

  async function save() {
    setError(null);
    if (lines.some((l) => !l.product && !tidy(l.newName ?? ""))) return setError("Enter the item name before adding it to the purchase.");
    if (!date) return setError("Enter the date the goods were bought.");
    setBusy(true);
    try {
      const batch = buildPurchaseSave({
        businessId: b.business.id,
        branchId: b.branch.id,
        userId: b.userId,
        existing: existing ?? undefined,
        supplierName,
        suppliers: suppliers.data ?? [],
        lines: input,
        discount: parseAmount(discount),
        amountPaid: totals.amountPaid,
        notes,
        purchaseDate: date,
      });
      await submitBatch(batch, ctx);
      void b.reloadProducts();
      router.push(backTo);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, editId ? "The changes couldn't be saved. Nothing was changed; try again." : "The goods couldn't be recorded. Nothing was saved; try again."));
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing) return;
    setBusy(true);
    try {
      await submitBatch(buildPurchaseDelete(existing, b.products), ctx);
      void b.reloadProducts();
      router.push(backTo);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The goods record couldn't be deleted."));
      setBusy(false);
      setDeleting(false);
    }
  }

  const header = (
    <div className="flex items-center gap-3 mb-6">
      <Link href={backTo} aria-label="Back" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
        <Icon name="arrow-left" size={22} />
      </Link>
      <div className="min-w-0">
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">{editId ? "Edit goods record" : "Goods bought"}</h1>
        <p className="text-[14px] text-ra-stone">
          {editId && existing ? `Changing ${existing.purchase_number}` : "What you bought and paid. The goods are added to stock."}
        </p>
      </div>
    </div>
  );

  if (!b.canManageStock)
    return (
      <>
        {header}
        <Notice tone="info">Only the owner or a manager can record goods bought.</Notice>
      </>
    );
  if (!params) return header;
  if (editId && existing === null)
    return (
      <>
        {header}
        <div className="max-w-[480px]">
          <Notice tone="warning">This goods record couldn&apos;t be found. It may have been deleted.</Notice>
          <ButtonLink href="/app/purchases" variant="secondary" className="mt-4">
            Back to goods bought
          </ButtonLink>
        </div>
      </>
    );
  if (editId && !existing)
    return (
      <>
        {header}
        {server.error ? <LoadError message="Couldn't load this goods record." onRetry={server.reload} /> : <p className="text-[15px] text-ra-stone">Loading the goods record…</p>}
      </>
    );

  return (
    <>
      {header}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_440px] gap-6 items-start pb-24 xl:pb-0">
        {/* Products */}
        <section aria-label="Add goods">
          <div className="relative mb-3">
            <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && query.trim() && !exact && results.length === 0 && addNew()}
              placeholder="Search your products, or type a new one"
              aria-label="Search products"
              className={`${inputClass} pl-11`}
              autoFocus={!editId}
            />
          </div>
          {b.productsError && <LoadError message="Couldn't refresh products." onRetry={b.reloadProducts} />}
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {query.trim() && !exact && (
              <li className="border-b border-ra-line-soft">
                <button type="button" onClick={addNew} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-ra-wash">
                  <span className="w-9 h-9 rounded-[11px] bg-ra-brand-tint text-ra-brand-text inline-flex items-center justify-center shrink-0">
                    <Icon name="plus" size={18} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-medium truncate">Add &ldquo;{tidy(query)}&rdquo; as a new product</span>
                    <span className="block text-[13px] text-ra-stone">Added to your products, and to this purchase.</span>
                  </span>
                </button>
              </li>
            )}
            {b.productsLoading && <li className="px-4 py-6 text-[14px] text-ra-stone">Loading products…</li>}
            {!b.productsLoading && results.length === 0 && !query.trim() && <li className="px-4 py-6 text-[14px] text-ra-stone">No products yet. Type the name of what you bought.</li>}
            {results.map((p) => {
              const inCart = lines.find((l) => l.product?.id === p.id);
              return (
                <li key={p.id} className="border-b border-ra-line-soft last:border-0">
                  <button type="button" onClick={() => add(p)} className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-ra-wash ${inCart ? "bg-ra-wash" : ""}`}>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium truncate">{p.name}</span>
                      <span className="block text-[13px] text-ra-stone ra-num truncate">
                        {p.is_service ? "Service" : `${count(branchStock(p, b.branch.id))} ${p.unit} in stock`}
                        {Number(p.cost_price ?? 0) > 0 ? ` · costs ${naira(p.cost_price)} per ${p.unit}` : ""}
                      </span>
                    </span>
                    {inCart ? (
                      <span className="text-[13px] font-semibold text-ra-brand-text ra-num">{count(parseAmount(inCart.quantity))} added</span>
                    ) : (
                      <span className="w-8 h-8 rounded-[10px] bg-ra-paper-deep inline-flex items-center justify-center">
                        <Icon name="plus" size={18} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-[13px] text-ra-stone mt-2.5">Tap a product to add it. Tap again for one more.</p>
        </section>

        {/* The purchase */}
        <section id="purchase" aria-label="This purchase" className="xl:sticky xl:top-6 rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field id="supplier" label={totals.amountOwed > 0 ? "Supplier *" : "Supplier"} className="mb-0">
              <input id="supplier" list="supplier-list" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Who did you buy from?" className={inputClass} autoComplete="off" />
              <datalist id="supplier-list">
                {(suppliers.data ?? []).map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </Field>
            <Field id="date" label="Date bought" className="mb-0">
              <input id="date" type="date" value={date} max={localDateString()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div className="flex gap-2 -mt-2">
            {[
              { label: "Today", value: localDateString() },
              { label: "Yesterday", value: yesterday() },
            ].map((d) => (
              <button
                key={d.label}
                type="button"
                onClick={() => setDate(d.value)}
                className={`h-8 px-3 rounded-full text-[13px] font-medium border ${date === d.value ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "border-ra-line text-ra-graphite hover:bg-ra-wash"}`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div>
            <h2 className="text-[16px] font-semibold mb-2">
              Items{lines.length ? <span className="text-ra-stone font-normal"> · {lines.length}</span> : null}
            </h2>
            {lines.length === 0 ? (
              <p className="text-[14px] text-ra-stone py-6 px-4 text-center rounded-[14px] bg-ra-paper-deep">Add goods, then set how many and what each cost.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {lines.map((l) => {
                  const unit = l.product?.unit ?? l.newUnit;
                  return (
                    <li key={l.key} className="rounded-[14px] bg-ra-paper-deep p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[15px] font-medium">
                          {l.product?.name ?? l.newName}
                          {!l.product && <span className="ml-2 align-middle text-[11.5px] font-semibold rounded-full px-2 py-0.5 bg-ra-brand-tint text-ra-brand-text">New product</span>}
                        </p>
                        <button type="button" aria-label={`Remove ${l.product?.name ?? l.newName}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="w-8 h-8 -mt-1 -mr-1 inline-flex items-center justify-center rounded-[9px] text-ra-stone hover:text-ra-red-text">
                          <Icon name="x" size={18} />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <label className="text-[12.5px] text-ra-stone">
                          Quantity ({unit})
                          <input inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value.replace(/[^0-9.]/g, "") })} className={`${inputClass} min-h-11 mt-1 ra-num`} />
                        </label>
                        <label className="text-[12.5px] text-ra-stone">
                          Cost each
                          <input inputMode="decimal" value={l.cost} placeholder="0" onChange={(e) => update(l.key, { cost: e.target.value.replace(/[^0-9.]/g, "") })} className={`${inputClass} min-h-11 mt-1 ra-num`} />
                        </label>
                        {!l.product && (
                          <>
                            <label className="text-[12.5px] text-ra-stone">
                              Unit
                              <select value={l.newUnit} onChange={(e) => update(l.key, { newUnit: e.target.value })} className={`${inputClass} min-h-11 mt-1`}>
                                {UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="text-[12.5px] text-ra-stone">
                              Selling price (optional)
                              <input inputMode="decimal" value={l.newPrice} placeholder="Same as cost" onChange={(e) => update(l.key, { newPrice: e.target.value.replace(/[^0-9.]/g, "") })} className={`${inputClass} min-h-11 mt-1 ra-num`} />
                            </label>
                          </>
                        )}
                      </div>
                      <p className="text-right text-[14px] font-semibold ra-num mt-2">{naira(Number((parseAmount(l.quantity) * parseAmount(l.cost)).toFixed(2)))}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-baseline justify-between">
            <span className="text-[15px] text-ra-graphite">Purchase total</span>
            <span className="text-[26px] font-semibold tracking-[-0.6px] ra-num">{naira(totals.totalAmount)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="discount" label="Discount" className="mb-0">
              <MoneyInput id="discount" value={discount} onChange={setDiscount} />
            </Field>
            <Field id="paid" label="Amount paid" className="mb-0">
              <MoneyInput id="paid" value={paid} onChange={setPaid} placeholder={String(before.totalAmount)} />
            </Field>
          </div>
          {paid.trim() === "" && <p className="text-[12.5px] text-ra-stone -mt-2">Amount paid follows the total until you change it.</p>}
          {totals.amountOwed > 0 && (
            <Notice tone="warning">
              You will owe {tidy(supplierName) || "this supplier"}{" "}
              <strong className="ra-num">{naira(totals.amountOwed)}</strong>. It is saved on their account.
            </Notice>
          )}
          <Field id="notes" label="Note (optional)" className="mb-0">
            <input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="e.g. delivered late" className={inputClass} />
          </Field>

          {error && <Notice tone="danger">{error}</Notice>}
          <Button size="lg" full loading={busy && !deleting} disabled={lines.length === 0 || busy} onClick={save}>
            {editId ? "Save changes" : "Record goods"} · {naira(totals.totalAmount)}
          </Button>
          <p className="text-[12.5px] text-ra-stone text-center -mt-1">
            {editId ? "Stock moves by the difference from the record as it was." : "The goods are added to stock in this branch."}
          </p>
          {editId && (
            <Button variant="danger-soft" icon="trash" full onClick={() => setDeleting(true)} disabled={busy}>
              Delete goods record
            </Button>
          )}
        </section>
      </div>

      {lines.length > 0 && (
        <a
          href="#purchase"
          className="xl:hidden fixed left-4 right-4 lg:left-[296px] lg:right-8 bottom-[calc(70px+env(safe-area-inset-bottom))] lg:bottom-6 z-20 flex items-center justify-between rounded-[16px] bg-ra-ink text-ra-on-ink px-5 h-14 shadow-[0_8px_24px_rgba(0,18,25,0.18)]"
        >
          <span className="text-[15px] font-medium">
            {lines.length} {lines.length === 1 ? "item" : "items"}
          </span>
          <span className="text-[16px] font-semibold ra-num">{naira(totals.totalAmount)} · Payment</span>
        </a>
      )}

      {deleting && existing && (
        <Sheet title="Delete goods record?" onClose={() => setDeleting(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {`${existing.purchase_number} will be deleted, with the stock it added and anything still owed on it. This can't be undone.`}
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setDeleting(false)}>
              Keep
            </Button>
            <Button variant="danger" full loading={busy} onClick={remove}>
              Delete
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}
