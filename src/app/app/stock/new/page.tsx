"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput } from "@/components/app/fields";
import PurchaseFields from "@/components/app/PurchaseFields";
import Icon from "@/components/ra/Icon";
import { Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { parseAmount } from "@/lib/format";
import { fetchSuppliers } from "@/lib/data/queries";
import { buildNewProduct, purchaseProblem, submitBatch, type PurchaseChoice } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { db } from "@/lib/client/db";
import { PRODUCT_UNITS } from "@/lib/shared/constants";
import type { Category } from "@/lib/shared/types";

export default function NewProductPage() {
  const b = useBusiness();
  const router = useRouter();
  const suppliers = useLoader(`suppliers:${b.business.id}`, () => fetchSuppliers(b.business.id));
  const categories = useLoader(`categories:${b.business.id}`, async () => {
    const { data, error } = await db().from("categories").select("*").eq("business_id", b.business.id).order("name");
    if (error) throw error;
    return (data ?? []) as Category[];
  });
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("piece");
  const [isService, setIsService] = useState(false);
  const [cost, setCost] = useState("");
  const [selling, setSelling] = useState("");
  const [qty, setQty] = useState("");
  const [reorder, setReorder] = useState("5");
  const [categoryId, setCategoryId] = useState("");
  const [sku, setSku] = useState("");
  const [purchase, setPurchase] = useState<PurchaseChoice>({ record: true, supplierName: "", paidInFull: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!b.canManageStock) {
    return (
      <Notice tone="info" className="max-w-[520px]">
        Only the owner or a manager can add products. Ask them to add it, or record it on their phone.
      </Notice>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const tidy = name.replace(/\s+/g, " ").trim();
    if (!tidy) return setError("Enter the product name.");
    if (b.products.some((p) => p.name.trim().toLowerCase() === tidy.toLowerCase()))
      return setError(`You already have a product called “${tidy}”. Restock it from the Stock list instead.`);
    if (parseAmount(selling) <= 0) return setError("Enter the selling price.");
    const opening = isService ? 0 : parseAmount(qty);
    const problem = opening > 0 ? purchaseProblem(purchase) : null;
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await submitBatch(
        buildNewProduct({
          businessId: b.business.id,
          branchId: b.branch.id,
          userId: b.userId,
          product: {
            name: tidy,
            unit,
            cost_price: parseAmount(cost),
            selling_price: parseAmount(selling),
            reorder_level: Math.max(0, parseAmount(reorder)),
            is_service: isService,
            category_id: categoryId || null,
            sku: sku.trim() || null,
          },
          openingQuantity: opening,
          purchase,
          suppliers: suppliers.data ?? [],
        }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      void b.reloadProducts();
      router.push("/app/stock");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The product couldn't be saved. Nothing was recorded; try again."));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[640px]">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/app/stock" aria-label="Back to stock" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">Add product</h1>
      </div>
      <form onSubmit={save} className="rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-6 flex flex-col gap-4">
        <Field id="pn" label="Product name" required className="mb-0">
          <TextInput id="pn" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus placeholder="e.g. Peak Milk 400g" />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field id="pu" label="Sold by" className="mb-0">
            <select id="pu" value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass}>
              {PRODUCT_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="pc" label="Category (optional)" className="mb-0">
            <select id="pc" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
              <option value="">None</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2.5 text-[14.5px] cursor-pointer">
          <input type="checkbox" checked={isService} onChange={(e) => setIsService(e.target.checked)} className="w-4 h-4 accent-[var(--ra-brand)]" />
          This is a service (no stock to count)
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field id="pcost" label="Cost price" className="mb-0">
            <MoneyInput id="pcost" value={cost} onChange={setCost} />
          </Field>
          <Field id="psell" label="Selling price" required className="mb-0">
            <MoneyInput id="psell" value={selling} onChange={setSelling} required />
          </Field>
        </div>
        {!isService && (
          <div className="grid grid-cols-2 gap-3">
            <Field id="pq" label="Opening stock" className="mb-0">
              <input id="pq" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} placeholder="0" />
            </Field>
            <Field id="pr" label="Warn me at" hint="Low-stock alert level" className="mb-0">
              <input id="pr" inputMode="decimal" value={reorder} onChange={(e) => setReorder(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} />
            </Field>
          </div>
        )}
        <Field id="psku" label="SKU or code (optional)" className="mb-0">
          <TextInput id="psku" value={sku} onChange={(e) => setSku(e.target.value)} maxLength={60} />
        </Field>
        {!isService && parseAmount(qty) > 0 && <PurchaseFields value={purchase} onChange={setPurchase} suppliers={suppliers.data ?? []} />}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          Save product
        </Button>
      </form>
    </div>
  );
}
