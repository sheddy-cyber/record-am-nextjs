"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import BarcodeScanner from "@/components/app/BarcodeScanner";
import { useBusiness } from "@/components/app/Business";
import { BackHeader, TwoColumn } from "@/components/app/Page";
import { ConfirmSheet, ProductFields, ProductPreview, PurchaseLinkFields, defaultPurchaseLink } from "@/components/app/ProductForm";
import { showToast } from "@/components/app/Toast";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { fetchSuppliers } from "@/lib/data/queries";
import { buildNewProduct, purchaseProblem, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { Product } from "@/lib/shared/types";

const tidyName = (s: string) => s.trim().replace(/\s+/g, " ");
const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/\.00$/, "").replace(/(\.\d*[1-9])0+$/, "$1"));

const UNIT_WORDS: Record<string, string> = {
  piece: "piece", pieces: "piece", pcs: "piece", pc: "piece", item: "piece", items: "piece",
  pack: "pack", packs: "pack", pk: "pack", pks: "pack", packet: "pack", packets: "pack",
  carton: "carton", cartons: "carton", ctn: "carton", ctns: "carton", box: "carton", boxes: "carton",
  bag: "bag", bags: "bag",
  dozen: "dozen", dozens: "dozen",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  g: "g", gram: "g", grams: "g",
  litre: "litre", litres: "litre", liter: "litre", liters: "litre", l: "litre",
  ml: "ml", mls: "ml",
  bottle: "bottle", bottles: "bottle", btl: "bottle", btls: "bottle",
  tin: "tin", tins: "tin", can: "tin", cans: "tin",
  roll: "roll", rolls: "roll",
  yard: "yard", yards: "yard", yds: "yard",
  metre: "metre", metres: "metre", meter: "metre", meters: "metre", m: "metre",
  pair: "pair", pairs: "pair",
};

/** "2 packs" → 2 and pack, as the phone reads a market list request. */
function parsePrefillQuantity(raw?: string | null): { quantity: string; unit?: string } {
  if (!raw?.trim()) return { quantity: "" };
  const t = raw.trim();
  const m = t.match(/^(\d+(\.\d+)?)/) || t.match(/(\d+(\.\d+)?)/);
  const unit = t
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .split(/\s+/)
    .map((w) => UNIT_WORDS[w])
    .find(Boolean);
  return { quantity: m ? m[1] : "", unit };
}

/** The phone's Add Stock screen: a new stock or service item. */
export default function AddStockPage() {
  const b = useBusiness();
  const router = useRouter();
  const canSetCost = (b.role === "owner" || b.role === "manager") && b.includeCosts;
  const suppliers = useLoader(b.canManageStock ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("piece");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [cost, setCost] = useState("");
  const [selling, setSelling] = useState("");
  const [qty, setQty] = useState("");
  const [reorder, setReorder] = useState("5");
  const [barcode, setBarcode] = useState("");
  const [isService, setIsService] = useState(false);
  const [purchase, setPurchase] = useState(defaultPurchaseLink);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askCost, setAskCost] = useState(false);
  const [duplicate, setDuplicate] = useState<Product | null>(null);

  // From the market list ("Add to stock") or a barcode that wasn't found.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const parsed = parsePrefillQuantity(p.get("quantity"));
    /* eslint-disable react-hooks/set-state-in-effect */
    if (p.get("name")) setName(p.get("name")!);
    if (parsed.quantity) setQty(parsed.quantity);
    if (parsed.unit) setUnit(parsed.unit);
    if (p.get("barcode")) setBarcode(p.get("barcode")!);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const opening = isService ? 0 : parseFloat(qty) || 0;

  const check = (confirmed = false) => {
    setError(null);
    if (!tidyName(name)) return setError("Enter a product or service name.");
    if (!selling) return setError("Enter a selling price.");
    if (!tidyName(unit)) return setError("Select a unit of measurement or enter a custom unit.");
    const dupe = b.products.find((p) => tidyName(p.name).toLowerCase() === tidyName(name).toLowerCase());
    if (dupe) return setDuplicate(dupe);
    if (!isService && qty.trim() && (!Number.isFinite(parseFloat(qty)) || parseFloat(qty) < 0)) return setError("Enter a valid opening quantity.");
    const problem = opening > 0 && b.canManageStock ? purchaseProblem(purchase) : null;
    if (problem) return setError(problem);
    if (!confirmed && canSetCost && !isService && (parseFloat(cost) || 0) === 0) return setAskCost(true);
    void save();
  };

  async function save() {
    setAskCost(false);
    setBusy(true);
    try {
      const productName = tidyName(name);
      const productUnit = tidyName(unit);
      await submitBatch(
        buildNewProduct({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          product: {
            name: productName,
            unit: productUnit,
            cost_price: canSetCost ? parseFloat(cost) || 0 : 0,
            selling_price: parseFloat(selling) || 0,
            reorder_level: parseFloat(reorder) || 5,
            is_service: isService,
            category_id: categoryId,
            barcode: barcode.trim() || null,
          },
          openingQuantity: opening,
          purchase,
          suppliers: suppliers.data ?? [],
          staff: !b.canManageStock,
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      showToast("Product added", `${productName} is now in inventory${opening > 0 ? ` with ${fmt(opening)} ${productUnit}` : ""}.`);
      void b.reloadProducts();
      router.push("/app/stock");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The product couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[1080px]">
      <BackHeader href="/app/stock" title="Add Stock" subtitle="Create a new stock or service item." />
      <TwoColumn
        asideFirst
        aside={
          <>
      <div className="rounded-[16px] bg-ra-card border border-ra-line px-4 py-3 flex items-center gap-2.5">
        <p className="flex-1 text-[14px] font-medium text-ra-graphite">Adding many products?</p>
        <ButtonLink href="/app/stock/rapid" size="sm" variant="tinted">
          Batch
        </ButtonLink>
        <ButtonLink href="/app/import?type=stock" size="sm" variant="tinted">
          Excel
        </ButtonLink>
      </div>
            <ProductPreview name={name} unit={unit} selling={selling} cost={canSetCost ? cost : ""} qty={isService ? "" : qty} isService={isService} className="hidden xl:block" />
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
          onCost={setCost}
          selling={selling}
          onSelling={setSelling}
          reorder={reorder}
          onReorder={setReorder}
          qty={qty}
          onQty={setQty}
          qtyLabel={`Opening Quantity (${unit.trim() || "unit"})`}
          qtyHint="Set the starting stock while creating this product."
          isService={isService}
          onService={setIsService}
          barcode={barcode}
          onBarcode={setBarcode}
          onScan={() => setScanning(true)}
          canSetCost={canSetCost}
        />
        {!isService && <PurchaseLinkFields value={purchase} onChange={setPurchase} quantity={opening} />}
        {error && <Notice tone="danger" className="mt-4">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy} className="mt-5">
          {busy ? "Saving..." : "Add Product"}
        </Button>
      </form>
      </TwoColumn>

      {scanning && <BarcodeScanner title="Scan Product Barcode" subtitle="Point at any barcode or QR code on the packaging" onClose={() => setScanning(false)} onScan={(c) => setBarcode(c)} />}
      {askCost && (
        <ConfirmSheet
          title="Missing Cost Price"
          body={"Without a cost price, 100% of the selling price will be recorded as profit.\n\nDo you want to add a cost price or continue anyway?"}
          cancel="Add Cost Price"
          confirm="Continue Anyway"
          onCancel={() => setAskCost(false)}
          onConfirm={() => check(true)}
        />
      )}
      {duplicate && (
        <ConfirmSheet
          title="Duplicate Product"
          body={`"${duplicate.name}" already exists in stock. Would you like to update its stock quantity instead?`}
          cancel="Cancel"
          confirm="Update Stock"
          onCancel={() => setDuplicate(null)}
          onConfirm={() => router.replace(`/app/stock/edit?id=${duplicate.id}&restock=1`)}
        />
      )}
    </div>
  );
}
