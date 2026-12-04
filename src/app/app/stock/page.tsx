"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput, Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import PurchaseFields from "@/components/app/PurchaseFields";
import { LoadError } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Badge, Button, ButtonLink, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { count, naira, parseAmount } from "@/lib/format";
import { branchStock, fetchSuppliers } from "@/lib/data/queries";
import { buildProductRemove, buildRestock, costAfterRestock, purchaseProblem, submitBatch, type CostStrategy, type PurchaseChoice } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { Product } from "@/lib/shared/types";

type Filter = "all" | "alerts" | "out";

export default function StockPage() {
  return (
    <Suspense>
      <Stock />
    </Suspense>
  );
}

function Stock() {
  const b = useBusiness();
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>(params.get("filter") === "alerts" ? "alerts" : "all");
  const [query, setQuery] = useState("");
  const [restocking, setRestocking] = useState<Product | null>(null);
  const [managing, setManaging] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return b.products
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q))
      .filter((p) => {
        if (filter === "all") return true;
        if (p.is_service) return false;
        const s = branchStock(p, b.branch.id);
        return filter === "out" ? s <= 0 : s <= Number(p.reorder_level ?? 5);
      });
  }, [b.products, b.branch.id, filter, query]);

  const totals = useMemo(() => {
    let units = 0;
    let worth = 0;
    for (const p of b.products) {
      if (p.is_service) continue;
      const s = branchStock(p, b.branch.id);
      units += 1;
      worth += Math.max(0, s) * Number(b.includeCosts ? p.cost_price : p.selling_price);
    }
    return { units, worth };
  }, [b.products, b.branch.id, b.includeCosts]);

  return (
    <>
      <PageHeader
        title="Stock"
        subtitle={`${totals.units} products · ${b.includeCosts ? "worth" : "selling value"} ${naira(totals.worth)}`}
        actions={
          <>
            <ButtonLink href="/app/stock/history" variant="secondary" icon="clock">
              History
            </ButtonLink>
            {b.canManageStock && (
              <ButtonLink href="/app/stock/damage" variant="secondary" icon="alert-triangle">
                Damaged goods
              </ButtonLink>
            )}
            {b.canManageStock && (
              <ButtonLink href="/app/stock/new" icon="plus">
                Add product
              </ButtonLink>
            )}
          </>
        }
      />
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" aria-label="Search products" className={`${inputClass} sm:max-w-[360px]`} />
        <Segmented
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "alerts", label: "Running low" },
            { value: "out", label: "Out of stock" },
          ]}
        />
      </div>
      {b.productsError && <LoadError message="Couldn't refresh stock." onRetry={b.reloadProducts} />}

      <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
        <div className="hidden md:grid grid-cols-[1fr_120px_120px_120px_110px] gap-3 px-4 py-2.5 text-[12px] font-medium uppercase tracking-[0.6px] text-ra-stone border-b border-ra-line">
          <span>Product</span>
          <span className="text-right">In stock</span>
          <span className="text-right">Selling price</span>
          <span className="text-right">{b.includeCosts ? "Cost price" : ""}</span>
          <span />
        </div>
        {b.productsLoading && <p className="px-4 py-6 text-[14px] text-ra-stone">Loading stock…</p>}
        {!b.productsLoading && rows.length === 0 && (
          <p className="px-4 py-6 text-[14px] text-ra-stone">{b.products.length === 0 ? "No products yet." : "Nothing matches."}</p>
        )}
        <ul>
          {rows.map((p) => {
            const s = branchStock(p, b.branch.id);
            const out = !p.is_service && s <= 0;
            const low = !p.is_service && !out && s <= Number(p.reorder_level ?? 5);
            return (
              <li key={p.id} className="grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,1fr)_84px_108px_108px_auto] gap-x-3 gap-y-1 items-center px-4 py-3 border-b border-ra-line-soft last:border-0">
                <span className="min-w-0">
                  <button type="button" onClick={() => setManaging(p)} className="block max-w-full text-left text-[15px] font-medium truncate hover:underline underline-offset-2">
                    {p.name}
                  </button>
                  <span className="block text-[12.5px] text-ra-stone truncate">
                    {p.category?.name ? `${p.category.name} · ` : ""}
                    {p.unit}
                    {p.sku ? ` · ${p.sku}` : ""}
                  </span>
                </span>
                <span className="text-right ra-num text-[15px]">
                  {p.is_service ? (
                    <Badge>Service</Badge>
                  ) : out ? (
                    <Badge tone="danger">Out</Badge>
                  ) : (
                    <span className={low ? "text-ra-amber-text font-medium" : ""}>{count(s)}</span>
                  )}
                </span>
                <span className="hidden md:block text-right ra-num text-[15px]">{naira(p.selling_price)}</span>
                <span className="hidden md:block text-right ra-num text-[15px] text-ra-graphite">{b.includeCosts ? naira(p.cost_price) : ""}</span>
                <span className="col-span-2 md:col-span-1 flex md:justify-end items-center gap-3">
                  <span className="md:hidden text-[13px] text-ra-stone ra-num">
                    {naira(p.selling_price)}
                    {b.includeCosts ? ` · cost ${naira(p.cost_price)}` : ""}
                  </span>
                  <span className="ml-auto md:ml-0 flex items-center gap-1.5">
                    {b.canManageStock && !p.is_service && (
                      <Button size="sm" variant="tinted" icon="plus" onClick={() => setRestocking(p)}>
                        Restock
                      </Button>
                    )}
                    <button type="button" aria-label={`Manage ${p.name}`} onClick={() => setManaging(p)} className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center text-ra-graphite hover:bg-ra-wash">
                      <Icon name="more" size={18} />
                    </button>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {restocking && <RestockSheet product={restocking} onClose={() => setRestocking(null)} />}
      {managing && (
        <ManageSheet
          product={managing}
          onClose={() => setManaging(null)}
          onRestock={() => { setRestocking(managing); setManaging(null); }}
          onDelete={() => { setDeleting(managing); setManaging(null); }}
        />
      )}
      {deleting && <DeleteSheet product={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}

function RestockSheet({ product, onClose }: { product: Product; onClose: () => void }) {
  const b = useBusiness();
  const suppliers = useLoader(`suppliers:${b.business.id}`, () => fetchSuppliers(b.business.id));
  const current = branchStock(product, b.branch.id);
  const [qty, setQty] = useState("");
  const [unitCost, setUnitCost] = useState(String(product.cost_price ?? ""));
  const [selling, setSelling] = useState(String(product.selling_price ?? ""));
  const [strategy, setStrategy] = useState<CostStrategy>("weighted");
  const [purchase, setPurchase] = useState<PurchaseChoice>({ record: true, supplierName: "", paidInFull: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const quantity = parseAmount(qty);
  const cost = parseAmount(unitCost);
  const nextCost = costAfterRestock({ currentStock: current, currentCost: Number(product.cost_price ?? 0), addedQuantity: quantity, newUnitCost: cost, strategy });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (quantity <= 0) return setError("Enter how many you're adding.");
    const problem = purchaseProblem(purchase);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await submitBatch(
        buildRestock({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          product,
          currentStock: current,
          quantity,
          unitCost: cost,
          costStrategy: strategy,
          sellingPrice: selling.trim() ? parseAmount(selling) : undefined,
          purchase,
          suppliers: suppliers.data ?? [],
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      void b.reloadProducts();
      onClose();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The restock couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <Sheet title={`Restock ${product.name}`} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <p className="text-[14px] text-ra-graphite -mt-2">
          {count(current)} {product.unit} in stock now at {b.branch.name}.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field id="rq" label={`Quantity added (${product.unit})`} className="mb-0">
            <input id="rq" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} autoFocus required />
          </Field>
          <Field id="rc" label="Cost per unit" className="mb-0">
            <MoneyInput id="rc" value={unitCost} onChange={setUnitCost} />
          </Field>
        </div>
        {quantity > 0 && cost > 0 && cost !== Number(product.cost_price ?? 0) && (
          <div>
            <p className="text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">New cost price</p>
            <Segmented
              label="New cost price"
              value={strategy}
              onChange={setStrategy}
              options={[
                { value: "weighted", label: "Average" },
                { value: "new", label: "Use new cost" },
                { value: "old", label: "Keep old" },
              ]}
            />
            <p className="text-[12.5px] text-ra-stone mt-1.5 ml-0.5">Cost price becomes {naira(nextCost)}.</p>
          </div>
        )}
        <Field id="rs" label="Selling price" className="mb-0">
          <MoneyInput id="rs" value={selling} onChange={setSelling} />
        </Field>
        <PurchaseFields value={purchase} onChange={setPurchase} suppliers={suppliers.data ?? []} />
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Add {quantity > 0 ? `${count(quantity)} ${product.unit}` : "stock"}
        </Button>
        <p className="text-[12.5px] text-ra-stone text-center -mt-1 flex items-center justify-center gap-1.5">
          <Icon name="info" size={14} /> Stock is added on the server, so sales on other devices still count.
        </p>
      </form>
    </Sheet>
  );
}

/** The phone's product options: restock, update stock and pricing, record damage, delete. */
function ManageSheet({ product, onClose, onRestock, onDelete }: { product: Product; onClose: () => void; onRestock: () => void; onDelete: () => void }) {
  const b = useBusiness();
  const stock = branchStock(product, b.branch.id);
  const row = "w-full flex items-center gap-3 px-4 py-3.5 text-left text-[15px] hover:bg-ra-wash border-b border-ra-line-soft last:border-0";
  return (
    <Sheet title={product.name} onClose={onClose}>
      <p className="text-[14px] text-ra-stone -mt-2 mb-4">
        {product.is_service ? "Service" : `${count(stock)} ${product.unit} in stock at ${b.branch.name}`} · sells for {naira(product.selling_price)}
      </p>
      <div className="rounded-[16px] border border-ra-line overflow-hidden">
        {b.canManageStock && !product.is_service && (
          <button type="button" className={row} onClick={onRestock}>
            <Icon name="plus" size={19} /> Restock
          </button>
        )}
        <ButtonRow href={`/app/stock/edit?id=${product.id}`} icon="edit" label="Update stock and pricing" />
        {b.canManageStock && !product.is_service && <ButtonRow href={`/app/stock/damage?id=${product.id}`} icon="alert-triangle" label="Record damaged stock" />}
        {b.canManageStock && (
          <button type="button" className={`${row} text-ra-red-text`} onClick={onDelete}>
            <Icon name="trash" size={19} /> Delete product
          </button>
        )}
      </div>
    </Sheet>
  );
}

function ButtonRow({ href, icon, label }: { href: string; icon: "edit" | "alert-triangle"; label: string }) {
  return (
    <Link href={href} className="w-full flex items-center gap-3 px-4 py-3.5 text-[15px] hover:bg-ra-wash border-b border-ra-line-soft last:border-0">
      <Icon name={icon} size={19} /> {label}
    </Link>
  );
}

/** "Delete Product": hidden from stock and sales, with its sales and stock history kept. */
function DeleteSheet({ product, onClose }: { product: Product; onClose: () => void }) {
  const b = useBusiness();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    try {
      await submitBatch(buildProductRemove(product), { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      void b.reloadProducts();
      onClose();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The product couldn't be deleted. Try again."));
      setBusy(false);
    }
  };
  return (
    <Sheet title="Delete this product?" onClose={onClose}>
      <p className="text-[15px] text-ra-graphite mb-5">
        {`${product.name} will be removed from your stock list in every branch. Past sales, purchases and stock history that include it are kept.`}
      </p>
      {error && <Notice tone="danger" className="mb-4">{error}</Notice>}
      <div className="flex gap-2.5">
        <Button variant="secondary" full onClick={onClose}>
          Keep
        </Button>
        <Button variant="danger" full loading={busy} onClick={remove}>
          Delete
        </Button>
      </div>
    </Sheet>
  );
}
