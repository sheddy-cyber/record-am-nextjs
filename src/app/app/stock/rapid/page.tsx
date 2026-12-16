"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import BarcodeScanner from "@/components/app/BarcodeScanner";
import { useBusiness } from "@/components/app/Business";
import { Pill, PillRow } from "@/components/app/DateRangeFilter";
import { MoneyInput } from "@/components/app/fields";
import { BackHeader, TwoColumn } from "@/components/app/Page";
import { ConfirmSheet, PurchaseLinkFields, SectionTitle, defaultPurchaseLink, useCategories } from "@/components/app/ProductForm";
import { showToast } from "@/components/app/Toast";
import Icon from "@/components/ra/Icon";
import { Badge, Button, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { branchStock, fetchSuppliers } from "@/lib/data/queries";
import { buildNewProduct, buildProductUpdate, newId, purchaseProblem, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";

const COMMON_UNITS = ["piece", "carton", "pack", "bag", "kg", "bottle", "tin", "pair", "dozen"];
const num = (v: string) => parseFloat(v.replace(/,/g, "")) || 0;

interface SessionItem {
  id: string;
  name: string;
  unit: string;
  categoryName?: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  time: string;
}

/** The phone's Rapid Stock Entry: one item after another without leaving the screen. */
export default function RapidAddStockPage() {
  const b = useBusiness();
  const router = useRouter();
  const canSetPrices = b.role === "owner" || b.role === "manager";
  const categories = useCategories();
  const suppliers = useLoader(b.canManageStock ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  const nameRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [unit, setUnit] = useState("piece");
  const [cost, setCost] = useState("");
  const [selling, setSelling] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [barcode, setBarcode] = useState("");
  const [keep, setKeep] = useState(true);
  const [purchase, setPurchase] = useState(defaultPurchaseLink);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<SessionItem[]>([]);
  const [newCat, setNewCat] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const matched = useMemo(() => {
    const n = name.trim().replace(/\s+/g, " ").toLowerCase();
    return n ? b.products.find((p) => p.name.trim().toLowerCase() === n) : undefined;
  }, [name, b.products]);
  const pricesLocked = !canSetPrices && Boolean(matched);
  const selectedCategory = categories.find((c) => c.id === categoryId);
  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };

  const createCategory = async () => {
    const clean = (newCat ?? "").trim();
    if (!clean) return;
    const existing = categories.find((c) => c.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) {
      setCategoryId(existing.id);
      setNewCat(null);
      return;
    }
    try {
      const now = new Date().toISOString();
      const row = { id: newId(), business_id: b.business.id, name: clean, created_at: now, updated_at: now };
      await submitBatch({ id: newId(), kind: "category", steps: [{ op: "insert", table: "categories", row }], summary: `Category ${clean} created`, createdAt: now }, ctx);
      setCategoryId(row.id);
      setNewCat(null);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "Failed to create category."));
    }
  };

  async function save(exitAfter: boolean) {
    setError(null);
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) {
      nameRef.current?.focus();
      return setError("Please enter a name for the product.");
    }
    const sell = num(selling);
    if (!pricesLocked && sell <= 0) return setError("Enter a selling price greater than zero.");
    const costNum = canSetPrices ? num(cost) : 0;
    const qty = num(quantity);
    const problem = qty > 0 && b.canManageStock ? purchaseProblem(purchase) : null;
    if (problem) return setError(problem);
    setSaving(true);
    try {
      let saved: { id: string; name: string; unit: string; selling_price: number };
      if (matched) {
        // An item already in stock: add to it (owners and managers may also change its prices).
        const nextSell = canSetPrices && sell > 0 ? sell : Number(matched.selling_price ?? 0);
        const nextCost = canSetPrices && costNum > 0 ? costNum : Number(matched.cost_price ?? 0);
        await submitBatch(
          buildProductUpdate({
            businessId: b.business.id,
            branchId: b.branch.id,
            userId: b.userId,
            product: matched,
            currentStock: branchStock(matched, b.branch.id),
            restockQuantity: qty > 0 ? qty : undefined,
            patch: {
              name: matched.name,
              unit: matched.unit,
              category_id: matched.category_id ?? null,
              reorder_level: Number(matched.reorder_level ?? 5),
              barcode: barcode.trim() || matched.barcode || null,
              sku: matched.sku ?? null,
              is_service: false,
              ...(canSetPrices ? { selling_price: nextSell, ...(b.includeCosts ? { cost_price: nextCost } : {}) } : {}),
            },
            purchase,
            suppliers: suppliers.data ?? [],
            staff: !b.canManageStock,
            restockNote: "Rapid entry restock",
          }),
          ctx,
        );
        saved = { id: matched.id, name: matched.name, unit: matched.unit, selling_price: nextSell };
      } else {
        const batch = buildNewProduct({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          product: { name: clean, unit: unit.trim() || "piece", cost_price: costNum, selling_price: sell, reorder_level: 5, is_service: false, category_id: categoryId, barcode: barcode.trim() || null },
          openingQuantity: qty,
          purchase,
          suppliers: suppliers.data ?? [],
          staff: !b.canManageStock,
          openingNote: "Rapid entry opening stock",
        });
        await submitBatch(batch, ctx);
        saved = { id: batch.id, name: clean, unit: unit.trim() || "piece", selling_price: sell };
      }
      navigator.vibrate?.(40);
      setItems((prev) => [
        {
          id: `${saved.id}-${Date.now()}`,
          name: saved.name,
          unit: saved.unit,
          categoryName: selectedCategory?.name,
          quantity: qty,
          costPrice: costNum,
          sellingPrice: pricesLocked ? Number(matched?.selling_price ?? 0) : sell,
          time: new Intl.DateTimeFormat("en-NG", { hour: "2-digit", minute: "2-digit" }).format(new Date()),
        },
        ...prev,
      ]);
      showToast("Added!", `${clean} (${qty} ${saved.unit}) added to stock.`);
      void b.reloadProducts();
      if (exitAfter) return router.push("/app/stock");
      setName("");
      setCost("");
      setSelling("");
      setQuantity("1");
      setBarcode("");
      if (!keep) {
        setCategoryId(null);
        setUnit("piece");
      }
      setTimeout(() => nameRef.current?.focus(), 100);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "Failed to add product."));
    } finally {
      setSaving(false);
    }
  }

  const leave = () => (name.trim() || selling.trim() ? setLeaving(true) : router.push("/app/stock"));

  return (
    <div className="max-w-[1120px]">
      <BackHeader
        href="/app/stock"
        onBack={leave}
        title="Rapid Stock Entry"
        subtitle={`${items.length} ${items.length === 1 ? "item" : "items"} added this session`}
        actions={
          <Button size="sm" onClick={() => router.push("/app/stock")}>
            Done
          </Button>
        }
      />
      <TwoColumn
        width={400}
        aside={
          items.length > 0 ? (
            <section>
              <SectionTitle>Added in this Session ({items.length})</SectionTitle>
              <SessionList items={items} />
            </section>
          ) : (
            <div className="hidden xl:block rounded-[20px] border border-dashed border-ra-line-strong p-5 text-center text-[13.5px] text-ra-stone">
              Items you add appear here, newest first, so you can see the whole delivery as you go.
            </div>
          )
        }
      >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
        className="rounded-[22px] bg-ra-card border border-ra-line p-4 flex flex-col gap-3.5"
      >
        <div>
          <label htmlFor="rn" className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
            Product Name *
          </label>
          <div className="relative">
            <input ref={nameRef} id="rn" autoFocus value={name} onChange={(e) => setName(e.target.value)} list="rapid-products" placeholder="e.g. Indomie Onion, Coca-Cola 50cl" className={`${inputClass} pr-10`} />
            <datalist id="rapid-products">
              {b.products.slice(0, 300).map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
            {name && (
              <button type="button" onClick={() => setName("")} aria-label="Clear name" className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center text-ra-stone">
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
          {matched && <p className="text-[12.5px] text-ra-brand-text mt-1.5 ml-0.5">Already in stock ({branchStock(matched, b.branch.id)} {matched.unit}). Saving adds to it.</p>}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-[13.5px] font-medium text-ra-graphite ml-0.5">Category</p>
            <button type="button" onClick={() => setNewCat((v) => (v === null ? "" : null))} className="inline-flex items-center gap-1 text-[12px] font-semibold">
              <Icon name="plus" size={12} /> New
            </button>
          </div>
          {newCat !== null && (
            <div className="flex gap-2 mb-2">
              <input value={newCat} autoFocus onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void createCategory())} placeholder="Category name..." className={`${inputClass} min-h-[42px]`} />
              <Button size="sm" disabled={!newCat.trim()} onClick={() => void createCategory()}>
                Add
              </Button>
            </div>
          )}
          <PillRow label="Category">
            <Pill label="General" active={categoryId === null} onClick={() => setCategoryId(null)} />
            {categories.map((c) => (
              <Pill key={c.id} label={c.name} active={categoryId === c.id} onClick={() => setCategoryId(c.id)} />
            ))}
          </PillRow>
        </div>

        <div>
          <p className="text-[13.5px] font-medium text-ra-graphite mb-1.5 ml-0.5">Unit</p>
          <PillRow label="Unit">
            {COMMON_UNITS.map((u) => (
              <Pill key={u} label={u} active={unit === u} onClick={() => setUnit(u)} />
            ))}
          </PillRow>
        </div>

        {pricesLocked && matched ? (
          <p className="flex items-center gap-2 rounded-[12px] bg-ra-paper-deep px-3 py-2.5 text-[13px] text-ra-graphite">
            <Icon name="lock" size={16} />
            {matched.name} sells at {naira(matched.selling_price)}. Only the owner or a manager can change its price.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {canSetPrices && b.includeCosts && (
              <div>
                <label htmlFor="rc" className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
                  Cost Price (₦)
                </label>
                <MoneyInput id="rc" value={cost} onChange={setCost} />
              </div>
            )}
            <div className={canSetPrices && b.includeCosts ? "" : "col-span-2"}>
              <label htmlFor="rs" className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
                Selling Price (₦) *
              </label>
              <MoneyInput id="rs" value={selling} onChange={setSelling} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="rq" className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
              Quantity ({unit})
            </label>
            <input id="rq" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="1" className={`${inputClass} ra-num`} />
            <div className="flex gap-1.5 mt-2">
              {[1, 5, 10, 20].map((step) => (
                <button key={step} type="button" onClick={() => setQuantity(String(Math.max(1, num(quantity) + step)))} className="h-8 px-3 rounded-full bg-ra-paper-deep text-[12.5px] font-semibold hover:bg-ra-line-soft">
                  +{step}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="rb" className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
              Barcode (Optional)
            </label>
            <div className="relative">
              <input id="rb" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Scan or type" className={`${inputClass} pr-12`} />
              <button type="button" onClick={() => setScanning(true)} aria-label="Scan barcode" className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-[10px] bg-ra-paper-deep">
                <Icon name="maximize" size={15} />
              </button>
            </div>
          </div>
        </div>

        <PurchaseLinkFields value={purchase} onChange={setPurchase} quantity={num(quantity)} />

        <label className="flex items-center gap-2.5 text-[13.5px] cursor-pointer">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="w-[18px] h-[18px] accent-[var(--ra-ink)]" />
          Keep category ({selectedCategory?.name || "General"}) &amp; unit ({unit}) for next item
        </label>

        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <Button type="submit" variant="accent" icon="plus-circle" loading={saving} className="flex-1">
            {saving ? "Saving..." : "Save & Add Next Product"}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => void save(true)}>
            Save &amp; Finish
          </Button>
        </div>
      </form>
      </TwoColumn>


      {scanning && <BarcodeScanner onClose={() => setScanning(false)} onScan={(c) => setBarcode(c)} />}
      {leaving && (
        <ConfirmSheet
          title="Unsaved Product"
          body="You have details typed for a product. Do you want to discard it and finish?"
          cancel="Keep Editing"
          confirm="Discard & Exit"
          danger
          onCancel={() => setLeaving(false)}
          onConfirm={() => router.push("/app/stock")}
        />
      )}
    </div>
  );
}

function SessionList({ items }: { items: SessionItem[] }) {
  return (
    <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden xl:max-h-[calc(100dvh-180px)] xl:overflow-y-auto">
      {items.map((i) => (
        <li key={i.id} className="flex items-center gap-3 px-4 py-3 border-b border-ra-line-soft last:border-0">
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-medium truncate">{i.name}</span>
            <span className="block text-[12.5px] text-ra-stone truncate ra-num">
              {i.categoryName || "General"} · {i.quantity} {i.unit} · Sell: {naira(i.sellingPrice)}
              {i.costPrice > 0 ? ` · Cost: ${naira(i.costPrice)}` : ""} · {i.time}
            </span>
          </span>
          <Badge tone="success">
            +{i.quantity} {i.unit}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
