"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { LoadError } from "@/components/app/records";
import BarcodeScanner from "@/components/app/BarcodeScanner";
import { Pill, PillRow } from "@/components/app/DateRangeFilter";
import PrintStockSheet from "@/components/app/PrintStockSheet";
import { ListColumns, RecordsEmpty, SearchBox } from "@/components/app/summary";
import Sheet from "@/components/app/Sheet";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { db, dbMessage } from "@/lib/client/db";
import { count, naira } from "@/lib/format";
import { branchStock } from "@/lib/data/queries";
import { buildProductRemove, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { Category, Product } from "@/lib/shared/types";

type Filter = "all" | "low_stock" | "out_of_stock";

// Wide screens: product, category, selling price, (cost), in stock; the manage button sits outside the row.
const COLS = "grid-cols-[minmax(0,2fr)_minmax(0,1fr)_120px_130px_48px]";
const COLS_COST = "grid-cols-[minmax(0,2fr)_minmax(0,1fr)_120px_120px_130px_48px]";
const ROW = "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_120px_130px]";
const ROW_COST = "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_120px_120px_130px]";

export default function StockPage() {
  return (
    <Suspense>
      <Stock />
    </Suspense>
  );
}

function Stock() {
  const b = useBusiness();
  const router = useRouter();
  const params = useSearchParams();
  const initial = params.get("filter");
  const [filter, setFilter] = useState<Filter>(initial === "alerts" || initial === "low" ? "low_stock" : initial === "out" ? "out_of_stock" : "all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [managing, setManaging] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [adding, setAdding] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<{ code: string; product: Product | null } | null>(null);
  const cats = useLoader(`categories:${b.business.id}`, async () => {
    const { data, error } = await db().from("categories").select("*").eq("business_id", b.business.id).order("name");
    if (error) throw error;
    return (data ?? []) as Category[];
  });
  const canManage = b.role === "owner" || b.role === "manager";
  const stockOf = (p: Product) => branchStock(p, b.branch.id);

  // Every category name in use; "General" for products without one.
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of cats.data ?? []) if (c.name?.trim()) set.add(c.name.trim());
    for (const p of b.products) if (p.category?.name?.trim()) set.add(p.category.name.trim());
    const list = [...set].sort((x, y) => x.localeCompare(y));
    if (b.products.some((p) => !p.category?.name?.trim()) && list.length > 0) list.push("General");
    return list;
  }, [cats.data, b.products]);

  const inCategory = useMemo(
    () => (category === "all" ? b.products : b.products.filter((p) => (p.category?.name?.trim() || "General").toLowerCase() === category.toLowerCase())),
    [b.products, category],
  );
  const stats = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of inCategory) {
      if (p.is_service) continue;
      const st = branchStock(p, b.branch.id);
      if (st <= 0) out++;
      else if (st <= Number(p.reorder_level ?? 5)) low++;
    }
    return { total: inCategory.length, low, out };
  }, [inCategory, b.branch.id]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inCategory.filter((p) => {
      if (q && !(p.name.toLowerCase().includes(q) || (p.category?.name ?? "").toLowerCase().includes(q) || (p.barcode ?? "").toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q))) return false;
      const st = branchStock(p, b.branch.id);
      if (filter === "low_stock") return !p.is_service && st > 0 && st <= Number(p.reorder_level ?? 5);
      if (filter === "out_of_stock") return !p.is_service && st <= 0;
      return true;
    });
  }, [inCategory, query, filter, b.branch.id]);

  const open = (p: Product) => router.push(`/app/stock/edit?id=${p.id}${canManage ? "" : "&restock=1"}`);
  const onScan = (code: string) => {
    const c = code.trim().toLowerCase();
    setFound({ code: code.trim(), product: b.products.find((p) => (p.barcode && p.barcode.trim().toLowerCase() === c) || p.id === code.trim()) ?? null });
  };

  return (
    <>
      <PageHeader
        title="Stock"
        subtitle={`${b.products.length} ${b.products.length === 1 ? "product" : "products"}${b.branches.length > 1 ? ` · ${b.branch.name}` : ""}`}
        actions={
          <>
            <Button variant="secondary" icon="printer" aria-label="Print or share stock list" onClick={() => setPrinting(true)}>
              Print
            </Button>
            {canManage && (
              <Button icon="plus" onClick={() => setAdding(true)}>
                Add stock
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-2.5 mb-4 xl:grid xl:grid-cols-[minmax(0,420px)_minmax(0,360px)] xl:gap-3 xl:items-center">
        <div className="relative">
          <SearchBox value={query} onChange={setQuery} placeholder={category === "all" ? "Search name or barcode" : `Search ${category}`} className="[&_input]:pr-[84px]" />
          <span aria-hidden="true" className="absolute right-[46px] top-1/2 -translate-y-1/2 w-px h-5 bg-ra-line" />
          <button type="button" onClick={() => setScanning(true)} aria-label="Scan barcode" className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-[10px] hover:bg-ra-wash">
            <Icon name="scan" size={19} />
          </button>
        </div>
        <Segmented
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All ${stats.total}` },
            { value: "low_stock", label: `Low ${stats.low}` },
            { value: "out_of_stock", label: `Out ${stats.out}` },
          ]}
        />
        {categories.length > 1 && (
          <PillRow label="Category" className="xl:col-span-2">
            <Pill label="All" active={category === "all"} onClick={() => setCategory("all")} />
            {categories.map((c) => (
              <Pill
                key={c}
                label={c}
                active={category.toLowerCase() === c.toLowerCase()}
                onClick={() => {
                  setCategory(c);
                  setFilter("all");
                }}
              />
            ))}
          </PillRow>
        )}
      </div>
      {b.productsError && <LoadError message="Couldn't refresh stock." onRetry={b.reloadProducts} />}

      <div>
        {b.productsLoading && b.products.length === 0 ? (
          <div className="rounded-[18px] bg-ra-card border border-ra-line h-[280px] animate-pulse" />
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3">
            <RecordsEmpty
              icon="box"
              title={b.products.length === 0 ? "Nothing in stock yet" : "No matches"}
              text={b.products.length === 0 ? "Add your first product and Record Am will track every unit in and out." : "Try another search, or clear the filters."}
              action={
                b.products.length === 0 ? (
                  canManage ? (
                    <ButtonLink href="/app/stock/new" size="sm" variant="secondary">
                      Add a product
                    </ButtonLink>
                  ) : undefined
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                      setCategory("all");
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
            {query.trim() && (
              <ButtonLink href={`/app/market-list?add=1&item=${encodeURIComponent(query.trim())}`} size="sm" variant="tinted" icon="shopping-bag">
                Add &ldquo;{query.trim()}&rdquo; to market list
              </ButtonLink>
            )}
          </div>
        ) : (
          <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            <ListColumns
              className={`${b.includeCosts ? COLS_COST : COLS} !pr-0`}
              columns={[
                { label: "Product" },
                { label: "Category" },
                { label: "Selling price", align: "right" },
                ...(b.includeCosts ? [{ label: "Cost price", align: "right" as const }] : []),
                { label: "In stock", align: "right" },
                { label: "" },
              ]}
            />
            <ul>
              {rows.map((p) => {
                const st = stockOf(p);
                const out = !p.is_service && st <= 0;
                const low = !p.is_service && st > 0 && st <= Number(p.reorder_level ?? 5);
                const tone = out ? "text-ra-red-text" : low ? "text-ra-amber-text" : "";
                return (
                  <li key={p.id} className="flex items-stretch border-b border-ra-line-soft last:border-0 hover:bg-ra-wash">
                    <button
                      type="button"
                      onClick={() => open(p)}
                      onContextMenu={(e) => {
                        if (!canManage) return;
                        e.preventDefault();
                        setManaging(p);
                      }}
                      className={`flex-1 min-w-0 flex items-center gap-3 pl-4 pr-2 xl:pr-3 py-3 text-left xl:grid ${b.includeCosts ? ROW_COST : ROW}`}
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] font-medium truncate">{p.name}</span>
                        <span className="block text-[12.5px] text-ra-stone truncate ra-num xl:hidden">
                          {naira(p.selling_price)} / {p.unit}
                          {p.category?.name ? `  ·  ${p.category.name}` : ""}
                          {b.includeCosts && p.cost_price ? `  ·  cost ${naira(p.cost_price)}` : ""}
                        </span>
                        <span className="hidden xl:block text-[12.5px] text-ra-stone truncate">
                          per {p.unit}
                          {p.barcode ? ` · ${p.barcode}` : ""}
                        </span>
                      </span>
                      <span className="hidden xl:block text-[13.5px] text-ra-graphite truncate">{p.category?.name || "General"}</span>
                      <span className="hidden xl:block text-right text-[14px] font-medium ra-num">{naira(p.selling_price)}</span>
                      {b.includeCosts && <span className="hidden xl:block text-right text-[14px] ra-num text-ra-graphite">{p.cost_price ? naira(p.cost_price) : "—"}</span>}
                      {p.is_service ? (
                        <span className="text-right text-[12.5px] text-ra-stone">Service</span>
                      ) : (
                        <span className="text-right shrink-0">
                          <span className={`block text-[16px] font-semibold ra-num ${tone}`}>
                            {count(st)}
                            <span className="hidden xl:inline text-[12.5px] font-normal text-ra-stone"> {p.unit}</span>
                          </span>
                          <span className={`block text-[12px] ${tone || "text-ra-stone"}`}>{out ? "Out of stock" : low ? "Running low" : "In stock"}</span>
                        </span>
                      )}
                    </button>
                    {canManage ? (
                      <button type="button" aria-label={`Manage ${p.name}`} onClick={() => setManaging(p)} className="w-10 xl:w-12 shrink-0 inline-flex items-center justify-center text-ra-graphite hover:bg-ra-paper-deep">
                        <Icon name="more" size={18} />
                      </button>
                    ) : (
                      <span aria-hidden="true" className="hidden xl:block w-12 shrink-0" />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {managing && (
        <ManageSheet
          product={managing}
          onClose={() => setManaging(null)}
          onRestock={() => router.push(`/app/stock/edit?id=${managing.id}&restock=1`)}
          onDelete={() => {
            setDeleting(managing);
            setManaging(null);
          }}
        />
      )}
      {deleting && <DeleteSheet product={deleting} onClose={() => setDeleting(null)} />}
      {adding && (
        <Sheet title="Add stock" onClose={() => setAdding(false)}>
          <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Choose how you want to add items</p>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden">
            {(
              [
                { icon: "box", title: "One item", subtitle: "Fill in the full details for a single product", go: () => router.push("/app/stock/new") },
                { icon: "list", title: "Several items", subtitle: "Enter one item after another without leaving the screen", go: () => router.push("/app/stock/rapid") },
                { icon: "scan", title: "Scan a barcode", subtitle: "Find, restock or add an item from its packaging", go: () => setScanning(true) },
                { icon: "file-text", title: "Import from Excel or CSV", subtitle: "Bring in a ready-made stock list", go: () => router.push("/app/import?type=stock") },
              ] as { icon: IconName; title: string; subtitle: string; go: () => void }[]
            ).map((o) => (
              <li key={o.title} className="border-b border-ra-line-soft last:border-0">
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    o.go();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-ra-wash"
                >
                  <span className="w-9 h-9 rounded-[11px] bg-ra-paper-deep inline-flex items-center justify-center shrink-0">
                    <Icon name={o.icon} size={18} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-medium">{o.title}</span>
                    <span className="block text-[12.5px] text-ra-stone">{o.subtitle}</span>
                  </span>
                  <Icon name="chevron-right" size={16} className="text-ra-pebble" />
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {scanning && <BarcodeScanner title="Scan Inventory Barcode" subtitle="Point at any product barcode to restock or register" onClose={() => setScanning(false)} onScan={onScan} />}
      {found && (
        <Sheet title={found.product ? `Found: ${found.product.name}` : "Barcode Not Found"} onClose={() => setFound(null)}>
          {found.product ? (
            <>
              <p className="text-[15px] text-ra-graphite mb-5 ra-num">
                Current stock: {count(stockOf(found.product))} {found.product.unit}.<br />
                Price: {naira(found.product.selling_price)}
              </p>
              <div className="flex flex-col gap-2.5">
                <Button full icon="plus" onClick={() => router.push(`/app/stock/edit?id=${found.product!.id}&restock=1`)}>
                  Restock (+ Stock)
                </Button>
                {b.role !== "auditor" && (found.product.is_service || stockOf(found.product) > 0) && (
                  <Button variant="secondary" full icon="shopping-cart" onClick={() => router.push(`/app/sales/new?product=${found.product!.id}`)}>
                    Record sale
                  </Button>
                )}
                <Button variant="secondary" full onClick={() => router.push(`/app/stock/edit?id=${found.product!.id}`)}>
                  View / Edit
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[15px] text-ra-graphite mb-5">
                No product in your catalog has barcode &ldquo;{found.code}&rdquo;. Would you like to add it as a new product?
              </p>
              <div className="flex gap-2.5">
                <Button variant="secondary" full onClick={() => setFound(null)}>
                  Cancel
                </Button>
                {canManage && (
                  <Button full onClick={() => router.push(`/app/stock/new?barcode=${encodeURIComponent(found.code)}`)}>
                    Add Product
                  </Button>
                )}
              </div>
            </>
          )}
        </Sheet>
      )}
      {printing && <PrintStockSheet initial={filter === "all" ? "all" : "low_and_out"} onClose={() => setPrinting(false)} />}
    </>
  );
}

/** The phone's product options: record a sale, restock, update stock and pricing, record damage, delete. */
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
        {b.role !== "auditor" && (product.is_service || stock > 0) && (
          <ButtonRow href={`/app/sales/new?product=${product.id}`} icon="shopping-cart" label="Record sale" />
        )}
        {!product.is_service && (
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

function ButtonRow({ href, icon, label }: { href: string; icon: IconName; label: string }) {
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
