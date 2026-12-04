"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput } from "@/components/app/fields";
import { useQueryParam } from "@/components/app/People";
import PurchaseFields from "@/components/app/PurchaseFields";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { db, dbMessage } from "@/lib/client/db";
import { count, naira, parseAmount } from "@/lib/format";
import { branchStock, fetchSuppliers } from "@/lib/data/queries";
import { buildProductUpdate, purchaseProblem, submitBatch, type PurchaseChoice } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { PRODUCT_UNITS } from "@/lib/shared/constants";
import type { Category, Product } from "@/lib/shared/types";

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/** The phone's "Update Stock & Pricing": a product's details, prices and the count in this branch. */
export default function EditProductPage() {
  const b = useBusiness();
  const id = useQueryParam("id");
  const product = id ? b.products.find((p) => p.id === id) : undefined;

  const header = (
    <div className="flex items-center gap-3 mb-6">
      <Link href="/app/stock" aria-label="Back to stock" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
        <Icon name="arrow-left" size={22} />
      </Link>
      <div className="min-w-0">
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">Edit product</h1>
        {product && <p className="text-[14px] text-ra-stone truncate">{product.name}</p>}
      </div>
    </div>
  );

  if (id === undefined || (!product && !b.productsReady))
    return (
      <>
        {header}
        <p className="text-[14px] text-ra-stone">Loading…</p>
      </>
    );
  if (!product)
    return (
      <>
        {header}
        <div className="max-w-[480px]">
          <Notice tone="warning">This product couldn&apos;t be found. It may have been deleted.</Notice>
          <ButtonLink href="/app/stock" variant="secondary" className="mt-4">
            Back to stock
          </ButtonLink>
        </div>
      </>
    );
  return (
    <>
      {header}
      <EditForm key={product.id} product={product} />
    </>
  );
}

function EditForm({ product }: { product: Product }) {
  const b = useBusiness();
  const router = useRouter();
  const manager = b.canManageStock;
  const suppliers = useLoader(manager ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  const categories = useLoader(`categories:${b.business.id}`, async () => {
    const { data, error } = await db().from("categories").select("*").eq("business_id", b.business.id).order("name");
    if (error) throw error;
    return (data ?? []) as Category[];
  });
  const current = branchStock(product, b.branch.id);
  const knownUnit = PRODUCT_UNITS.some((u) => u.value === product.unit);

  const [name, setName] = useState(product.name);
  const [unit, setUnit] = useState(knownUnit ? product.unit : "custom");
  const [customUnit, setCustomUnit] = useState(knownUnit ? "" : product.unit);
  const [categoryId, setCategoryId] = useState(product.category_id ?? "");
  const [isService, setIsService] = useState(Boolean(product.is_service));
  const [cost, setCost] = useState(Number(product.cost_price ?? 0) > 0 ? String(product.cost_price) : "");
  const [selling, setSelling] = useState(String(product.selling_price ?? ""));
  const [qty, setQty] = useState(String(Number(current.toFixed(2))));
  const [reorder, setReorder] = useState(String(product.reorder_level ?? 5));
  const [barcode, setBarcode] = useState(product.barcode ?? "");
  const [sku, setSku] = useState(product.sku ?? "");
  const [purchase, setPurchase] = useState<PurchaseChoice>({ record: true, supplierName: "", paidInFull: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lossOk, setLossOk] = useState(false);

  // Stock that changed elsewhere (a sale, a sync) moves the starting count with it.
  const [seen, setSeen] = useState(current);
  useEffect(() => {
    if (current === seen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeen(current);
    setQty((q) => (parseAmount(q) === seen ? String(Number(current.toFixed(2))) : q));
  }, [current, seen]);

  const counted = parseAmount(qty);
  const change = isService ? 0 : Number((counted - current).toFixed(2));
  const costNum = parseAmount(cost);
  const sellNum = parseAmount(selling);
  const showLoss = manager && b.includeCosts && costNum > 0 && sellNum > 0 && costNum > sellNum;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = tidy(name);
    const cleanUnit = tidy(unit === "custom" ? customUnit : unit);
    if (!cleanName) return setError("Enter a product or service name.");
    if (!cleanUnit) return setError("Select a unit of measurement or enter a custom unit.");
    const dupe = b.products.find((p) => p.id !== product.id && tidy(p.name).toLowerCase() === cleanName.toLowerCase());
    if (dupe) return setError(`${dupe.name} already exists in stock. Use a different name for this item.`);
    if (manager && (!selling.trim() || !Number.isFinite(sellNum) || sellNum < 0)) return setError("Enter a valid selling price.");
    if (!isService && (qty.trim() === "" || counted < 0)) return setError("Enter a valid stock quantity.");
    if (!manager && !product.is_service && isService && current > 0)
      return setError("Staff members cannot convert items with existing stock into services. Only owners and managers can reduce or clear stock.");
    if (!manager && change < 0)
      return setError(`Staff members are only permitted to increase stock quantity. Current on-hand stock is ${count(current)} ${product.unit}. To update stock, enter ${count(current)} or higher.`);
    if (showLoss && !lossOk) {
      setLossOk(true);
      return setError(`Your cost price (${naira(costNum)}) is higher than your selling price (${naira(sellNum)}). Each one sold loses ${naira(costNum - sellNum)}. Save again to keep these prices.`);
    }
    const linking = manager && change > 0 && purchase.record;
    const problem = linking ? purchaseProblem(purchase) : null;
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await submitBatch(
        buildProductUpdate({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          product,
          currentStock: current,
          countTo: isService ? undefined : counted,
          patch: {
            name: cleanName,
            unit: cleanUnit,
            category_id: categoryId || null,
            reorder_level: Math.max(0, parseAmount(reorder || "5")),
            barcode: barcode.trim() || null,
            sku: sku.trim() || null,
            is_service: isService,
            ...(manager ? { selling_price: sellNum, ...(b.includeCosts ? { cost_price: costNum } : {}) } : {}),
          },
          purchase: manager ? purchase : undefined,
          suppliers: suppliers.data ?? [],
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      void b.reloadProducts();
      router.push("/app/stock");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The product couldn't be saved. Nothing was changed; try again."));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-[640px] rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-6 flex flex-col gap-4">
      <Field id="en" label="Product name" required className="mb-0">
        <TextInput id="en" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="eu" label="Sold by" className="mb-0">
          <select id="eu" value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass}>
            {PRODUCT_UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
            <option value="custom">Other unit…</option>
          </select>
        </Field>
        <Field id="ec" label="Category (optional)" className="mb-0">
          <select id="ec" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
            <option value="">None</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {unit === "custom" && (
        <Field id="ecu" label="Your unit" className="mb-0">
          <TextInput id="ecu" value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} maxLength={30} placeholder="e.g. crate, bundle, plate" />
        </Field>
      )}
      <label className="flex items-center gap-2.5 text-[14.5px] cursor-pointer">
        <input type="checkbox" checked={isService} onChange={(e) => setIsService(e.target.checked)} className="w-4 h-4 accent-[var(--ra-brand)]" />
        This is a service (no stock to count)
      </label>
      {isService && !product.is_service && current > 0 && manager && (
        <Notice tone="warning">
          {`The ${count(current)} ${product.unit} in stock here will be cleared, and the change kept in stock history.`}
        </Notice>
      )}

      {manager ? (
        <div className="grid grid-cols-2 gap-3">
          {b.includeCosts && (
            <Field id="ecost" label="Cost price" className="mb-0">
              <MoneyInput id="ecost" value={cost} onChange={(v) => { setCost(v); setLossOk(false); }} />
            </Field>
          )}
          <Field id="esell" label="Selling price" required className="mb-0">
            <MoneyInput id="esell" value={selling} onChange={(v) => { setSelling(v); setLossOk(false); }} required />
          </Field>
        </div>
      ) : (
        <div className="rounded-[14px] bg-ra-paper-deep px-4 py-3 text-[14px] text-ra-graphite">
          Selling price <span className="font-semibold text-ra-ink ra-num">{naira(product.selling_price)}</span>. Only the owner or a manager can change prices.
        </div>
      )}

      {!isService && (
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="eq"
            label={`In stock at ${b.branch.name}`}
            hint={change > 0 ? `${count(change)} ${product.unit} more than now` : change < 0 ? `${count(-change)} ${product.unit} fewer than now` : `Now ${count(current)} ${product.unit}`}
            className="mb-0"
          >
            <input id="eq" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} />
          </Field>
          <Field id="er" label="Warn me at" hint="Low-stock alert level" className="mb-0">
            <input id="er" inputMode="decimal" value={reorder} onChange={(e) => setReorder(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} />
          </Field>
        </div>
      )}
      {manager && change > 0 && <PurchaseFields value={purchase} onChange={setPurchase} suppliers={suppliers.data ?? []} />}
      {manager && change > 0 && b.includeCosts && (
        <p className="text-[12.5px] text-ra-stone -mt-2">Adding stock at a different cost? Use Restock to average the old and new costs.</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="eb" label="Barcode (optional)" className="mb-0">
          <TextInput id="eb" value={barcode} onChange={(e) => setBarcode(e.target.value)} maxLength={80} />
        </Field>
        <Field id="esku" label="SKU or code (optional)" className="mb-0">
          <TextInput id="esku" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={60} />
        </Field>
      </div>
      {error && <Notice tone={lossOk && showLoss ? "warning" : "danger"}>{error}</Notice>}
      <Button type="submit" size="lg" full loading={busy}>
        Save changes
      </Button>
    </form>
  );
}
