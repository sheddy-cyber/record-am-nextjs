"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import BarcodeScanner from "@/components/app/BarcodeScanner";
import { useBusiness } from "@/components/app/Business";
import { BackHeader, TwoColumn } from "@/components/app/Page";
import { ConfirmSheet, CostStrategySelector, MarginLine, ProductFields, PurchaseLinkFields, defaultPurchaseLink, type CostStrategy } from "@/components/app/ProductForm";
import { RecordsEmpty } from "@/components/app/summary";
import { showToast } from "@/components/app/Toast";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { count, naira } from "@/lib/format";
import { branchStock, fetchSuppliers } from "@/lib/data/queries";
import { buildProductUpdate, purchaseProblem, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { Product } from "@/lib/shared/types";

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const round = (n: number) => Number(n.toFixed(2));
const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/\.00$/, "").replace(/(\.\d*[1-9])0+$/, "$1"));

/** The phone's Update Stock screen ("Edit product", or "Restock" with ?restock=1). */
export default function UpdateStockPage() {
  const b = useBusiness();
  const [id, setId] = useState<string | null | undefined>(undefined);
  const [restock, setRestock] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    /* eslint-disable react-hooks/set-state-in-effect */
    setId(p.get("id"));
    setRestock(p.get("restock") === "1");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const product = id ? b.products.find((p) => p.id === id) : undefined;

  if (id === undefined || (!product && !b.productsReady)) return <p className="text-[14px] text-ra-stone">Loading product details...</p>;
  if (!product)
    return (
      <div className="max-w-[560px]">
        <BackHeader href="/app/stock" title={restock ? "Restock Item" : "Update Stock"} />
        <RecordsEmpty
          icon="package"
          title="Product not found"
          text="This stock item could not be loaded."
          action={
            <ButtonLink href="/app/stock" size="sm" variant="secondary">
              Go Back
            </ButtonLink>
          }
        />
      </div>
    );
  return (
    <EditForm
      key={`${product.id}:${restock}`}
      product={product}
      restock={restock}
      onRestock={() => {
        window.history.replaceState(null, "", `?id=${product.id}&restock=1`);
        setRestock(true);
      }}
    />
  );
}

type Ask = null | "cost" | "missing-cost" | "loss" | "zero";

function EditForm({ product, restock, onRestock }: { product: Product; restock: boolean; onRestock: () => void }) {
  const b = useBusiness();
  const router = useRouter();
  const manager = b.role === "owner" || b.role === "manager";
  const suppliers = useLoader(manager ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  const current = branchStock(product, b.branch.id);
  const oldCost = Number(product.cost_price ?? 0);

  const [name, setName] = useState(product.name);
  const [unit, setUnit] = useState(product.unit);
  const [categoryId, setCategoryId] = useState<string | null>(product.category_id ?? null);
  const [cost, setCost] = useState(oldCost > 0 ? fmt(oldCost) : "");
  const [manualNewCost, setManualNewCost] = useState<number | null>(null);
  const [strategy, setStrategy] = useState<CostStrategy | null>(null);
  const [selling, setSelling] = useState(fmt(Number(product.selling_price ?? 0)));
  const [qty, setQty] = useState(restock ? "" : fmt(current));
  const [reorder, setReorder] = useState(fmt(Number(product.reorder_level ?? 5)));
  const [barcode, setBarcode] = useState(product.barcode ?? "");
  const [isService, setIsService] = useState(Boolean(product.is_service));
  const [purchase, setPurchase] = useState(defaultPurchaseLink);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask>(null);

  const parsedCost = parseFloat(cost) || 0;
  const parsedSelling = parseFloat(selling) || 0;
  const parsedQty = parseFloat(qty) || 0;
  const added = restock ? Math.max(0, round(parsedQty)) : Math.max(0, round(parsedQty - current));
  const newCost = manualNewCost !== null && manualNewCost > 0 ? manualNewCost : parsedCost > 0 && oldCost > 0 && Math.abs(parsedCost - oldCost) >= 0.01 ? parsedCost : 0;
  const costChanged = !isService && added > 0 && current > 0 && oldCost > 0 && newCost > 0 && Math.abs(newCost - oldCost) >= 0.01;
  const cleanUnit = unit.trim() || "unit";

  const changeCost = (v: string) => {
    setCost(v);
    const n = parseFloat(v);
    if (Number.isFinite(n) && n > 0 && oldCost > 0 && Math.abs(n - oldCost) >= 0.01) {
      setManualNewCost(n);
      setStrategy(null);
    } else if (Number.isFinite(n) && Math.abs(n - oldCost) < 0.01) {
      setManualNewCost(null);
      setStrategy(null);
    }
  };

  const hint = useMemo(() => {
    if (restock) return parsedQty > 0 ? `New total will be ${fmt(round(current + parsedQty))} ${cleanUnit}.` : `Added to the ${fmt(current)} already in stock.`;
    if (!manager)
      return parsedQty > 0 && parsedQty < current
        ? `Staff cannot reduce stock below current quantity (${fmt(current)} ${cleanUnit}).`
        : `Staff can only increase stock. Current on-hand: ${fmt(current)} ${cleanUnit}.`;
    return "Set the quantity currently available in this branch.";
  }, [restock, parsedQty, current, cleanUnit, manager]);

  // Checks in the phone's order; each question, once answered, carries on from where it was.
  const check = (from: Ask = null) => {
    setError(null);
    if (from === null) {
      if (restock && product.is_service) return setError("Services do not have stock to restock.");
      if (!tidy(name)) return setError("Enter a product or service name.");
      if (!selling) return setError("Enter a selling price.");
      if (!tidy(unit)) return setError("Select a unit of measurement or enter a custom unit.");
      const dupe = b.products.find((p) => p.id !== product.id && tidy(p.name).toLowerCase() === tidy(name).toLowerCase());
      if (dupe) return setError(`${dupe.name} already exists in stock. Use a different name for this item.`);
      if (!Number.isFinite(parsedSelling) || parsedSelling < 0) return setError("Enter a valid selling price.");
      if (cost.trim() && (!Number.isFinite(parseFloat(cost)) || parseFloat(cost) < 0)) return setError("Enter a valid cost price.");
      if (!isService && (!Number.isFinite(parsedQty) || parsedQty < 0 || (restock && (!qty.trim() || parsedQty <= 0))))
        return setError(restock ? "Enter a restock quantity greater than zero." : "Enter a valid stock quantity.");
      if (reorder.trim() && (!Number.isFinite(parseFloat(reorder)) || parseFloat(reorder) < 0)) return setError("Enter a valid reorder level.");
      if (!manager && !product.is_service) {
        if (isService && current > 0) return setError("Staff members cannot convert items with existing stock into services. Only owners and managers can reduce or clear stock.");
        if (!restock && parsedQty < current)
          return setError(`Staff members are only permitted to increase stock quantity. Current on-hand stock is ${fmt(current)} ${cleanUnit}. To update stock, please enter ${fmt(current)} or higher.`);
      }
      if (costChanged && strategy === null)
        return setError("The cost price has changed. Choose how to value your stock (average old and new, use the new cost, or keep the old cost) before saving.");
      const increase = isService ? 0 : restock ? parsedQty : round(parsedQty - current);
      const problem = increase > 0 && manager ? purchaseProblem(purchase) : null;
      if (problem) return setError(problem);
      // Quantity-only restock needs no price questions.
      const quantityOnly = restock && Math.abs(parsedCost - oldCost) < 0.01 && Math.abs(parsedSelling - Number(product.selling_price ?? 0)) < 0.01;
      if (quantityOnly) return void save();
    }
    if (from === null && manager && !isService && parsedCost === 0) return setAsk("missing-cost");
    if (from !== "loss" && from !== "zero" && manager && !isService && parsedCost > 0 && parsedCost >= parsedSelling) return setAsk(parsedCost > parsedSelling ? "loss" : "zero");
    void save();
  };

  async function save() {
    setAsk(null);
    setBusy(true);
    const cleanName = tidy(name);
    const cleanUnitName = tidy(unit);
    const next = isService ? 0 : restock ? round(current + parsedQty) : round(parsedQty);
    try {
      await submitBatch(
        buildProductUpdate({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          product,
          currentStock: current,
          countTo: isService || restock ? undefined : parsedQty,
          restockQuantity: restock && !isService ? parsedQty : undefined,
          patch: {
            name: cleanName,
            unit: cleanUnitName,
            category_id: categoryId || null,
            reorder_level: reorder.trim() ? parseFloat(reorder) : 5,
            barcode: barcode.trim() || null,
            sku: product.sku ?? null,
            is_service: isService,
            ...(manager ? { selling_price: parsedSelling, ...(b.includeCosts ? { cost_price: parsedCost } : {}) } : {}),
          },
          purchase,
          suppliers: suppliers.data ?? [],
          staff: !manager,
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      showToast(
        restock ? "Stock restocked" : "Product updated",
        isService ? `${cleanName} was saved as a service item.` : `${cleanName} now has ${fmt(next)} ${cleanUnitName} in stock.`,
      );
      void b.reloadProducts();
      router.push("/app/stock");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The product couldn't be saved. Nothing was changed; try again."));
      setBusy(false);
    }
  }

  const low = current <= Number(product.reorder_level || 0);
  return (
    <div className="max-w-[1080px]">
      <BackHeader href="/app/stock" title={restock ? "Restock" : "Edit product"} subtitle={product.name} />
      <TwoColumn
        asideFirst
        aside={
          <>
      {!product.is_service && (
        <div className="rounded-[22px] bg-ra-card border border-ra-line p-4 flex items-center gap-3">
          <div className="flex-1">
            <p className="text-[13.5px] font-medium text-ra-graphite">In stock at {b.branch.name}</p>
            <p className="text-[36px] leading-[42px] font-semibold tracking-[-0.8px] ra-num">
              {count(current)}
              <span className="text-[17px] font-normal text-ra-stone tracking-normal"> {product.unit}</span>
            </p>
            <p className={`text-[13px] ${current <= 0 ? "text-ra-red-text" : low ? "text-ra-amber-text" : "text-ra-stone"}`}>
              {current <= 0 ? "Out of stock" : `${low ? "Running low · " : ""}reorder at ${fmt(Number(product.reorder_level || 0))}`}
            </p>
          </div>
          {!restock && (
            <Button size="sm" icon="plus" onClick={onRestock}>
              Restock
            </Button>
          )}
        </div>
      )}
            {manager && !product.is_service && (
              <div className="hidden xl:flex flex-col rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                <Link href={`/app/stock/damage?id=${product.id}`} className="flex items-center gap-3 px-4 py-3 text-[14.5px] hover:bg-ra-wash border-b border-ra-line-soft">
                  <Icon name="alert-octagon" size={18} className="text-ra-stone" /> Record damaged stock
                </Link>
                <Link href={`/app/stock/history`} className="flex items-center gap-3 px-4 py-3 text-[14.5px] hover:bg-ra-wash">
                  <Icon name="list" size={18} className="text-ra-stone" /> Stock history
                </Link>
              </div>
            )}
          </>
        }
      >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <ProductFields
          name={name}
          onName={setName}
          unit={unit}
          onUnit={setUnit}
          categoryId={categoryId}
          onCategory={setCategoryId}
          cost={cost}
          onCost={changeCost}
          costExtra={
            costChanged ? (
              <CostStrategySelector
                oldCost={oldCost}
                newCost={newCost}
                currentStock={current}
                incomingQty={added}
                selected={strategy}
                unit={unit}
                onSelect={(c, s) => {
                  setStrategy(s);
                  setCost(fmt(c));
                }}
              />
            ) : null
          }
          selling={selling}
          onSelling={setSelling}
          sellingExtra={manager ? <MarginLine cost={parsedCost} selling={parsedSelling} isService={isService} /> : null}
          reorder={reorder}
          onReorder={setReorder}
          qty={qty}
          onQty={setQty}
          qtyLabel={restock ? `How many ${cleanUnit === "unit" ? "units" : cleanUnit} came in?` : `Quantity in stock (${cleanUnit})`}
          qtyHint={hint}
          qtyFirst={restock}
          qtyExtra={
            manager && !isService ? (
              <Link href={`/app/stock/damage?id=${product.id}`} className="text-[13.5px] text-ra-stone py-1.5">
                Some broke or expired? <span className="font-medium text-ra-brand-text">Record damage instead</span>
              </Link>
            ) : null
          }
          isService={isService}
          onService={(v) => {
            if (v && !manager && current > 0) return setError("Staff members cannot convert items with existing stock into services. Only owners and managers can change this.");
            setIsService(v);
          }}
          barcode={barcode}
          onBarcode={setBarcode}
          onScan={() => setScanning(true)}
          canSetCost={manager && b.includeCosts}
        />
        {!isService && <PurchaseLinkFields value={purchase} onChange={setPurchase} quantity={restock ? parsedQty : round(parsedQty - current)} />}
        {error && <Notice tone="danger" className="mt-4">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy} className="mt-5">
          {restock ? "Add to stock" : "Save changes"}
        </Button>
      </form>
      </TwoColumn>

      {scanning && <BarcodeScanner title="Scan Product Barcode" subtitle="Point at any barcode or QR code on the packaging" onClose={() => setScanning(false)} onScan={(c) => setBarcode(c)} />}
      {ask === "missing-cost" && (
        <ConfirmSheet
          title="Missing Cost Price"
          body={"Without a cost price, 100% of the selling price will be recorded as profit.\n\nDo you want to add a cost price or continue anyway?"}
          cancel="Add Cost Price"
          confirm="Continue Anyway"
          onCancel={() => setAsk(null)}
          onConfirm={() => check("cost")}
        />
      )}
      {(ask === "loss" || ask === "zero") && (
        <ConfirmSheet
          title={ask === "loss" ? "Potential Loss Warning" : "Zero Margin Warning"}
          icon="alert-triangle"
          danger={ask === "loss"}
          body={
            ask === "loss"
              ? `Your cost price (${naira(parsedCost)}) is higher than your selling price (${naira(parsedSelling)}).\n\nSelling at this price will register a loss of ${naira(parsedCost - parsedSelling)} per unit. Do you want to adjust your selling price or continue anyway?`
              : `Your cost price (${naira(parsedCost)}) is equal to your selling price (${naira(parsedSelling)}).\n\nYou will make zero profit on this item. Save anyway?`
          }
          cancel="Adjust Price"
          confirm="Save Anyway"
          onCancel={() => setAsk(null)}
          onConfirm={() => check(ask)}
        />
      )}
    </div>
  );
}
