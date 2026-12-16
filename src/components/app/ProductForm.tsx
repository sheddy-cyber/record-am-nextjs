"use client";

// The phone's product form pieces (components/inventory): ProductFormFields,
// CategoryPicker, CostStrategySelector, PurchaseLinkFields and the margin
// line under the selling price. Shared by Add stock, Update stock and Rapid add.
import { useMemo, useState } from "react";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button, Field, TextInput, inputClass } from "@/components/ra/ui";
import { useAppSettings } from "@/lib/client/appSettings";
import { db, dbMessage } from "@/lib/client/db";
import { count, naira } from "@/lib/format";
import { newId, submitBatch, type PurchaseChoice } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { fetchSuppliers } from "@/lib/data/queries";
import { calculateProfitMargin, calculateWeightedAverageCost } from "@/lib/shared/costing";
import { PRODUCT_UNITS } from "@/lib/shared/constants";
import type { Category } from "@/lib/shared/types";
import { useBusiness } from "./Business";
import { MoneyInput } from "./fields";
import Sheet from "./Sheet";
import { showToast } from "./Toast";

const CUSTOM_UNIT = "__custom_unit__";
const SUGGESTED_CATEGORIES = ["Beverages", "Groceries", "Snacks", "Toiletries", "Cosmetics", "Electronics", "Clothing"];

/** Categories, with ones created on this device but not yet synced. */
export function useCategories(): Category[] {
  const b = useBusiness();
  const list = useLoader(`categories:${b.business.id}`, async () => {
    const { data, error } = await db().from("categories").select("*").eq("business_id", b.business.id).order("name");
    if (error) throw error;
    return (data ?? []) as Category[];
  });
  return useMemo(() => {
    const byId = new Map((list.data ?? []).map((c) => [c.id, c]));
    for (const i of b.pending) for (const s of i.steps) if (s.op === "insert" && s.table === "categories") byId.set(String((s.row as Category).id), s.row as unknown as Category);
    return [...byId.values()].sort((x, y) => x.name.localeCompare(y.name));
  }, [list.data, b.pending]);
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone mb-2 px-1">{children}</h2>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="@container rounded-[18px] bg-ra-card border border-ra-line p-4 flex flex-col gap-3.5">{children}</div>;
}

function Switch({ label, description, value, onChange }: { label: string; description?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <span className="flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {description ? <span className="block text-[12.5px] leading-[17px] text-ra-stone mt-0.5">{description}</span> : null}
      </span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <span
        aria-hidden="true"
        className="mt-0.5 relative w-[46px] h-[28px] shrink-0 rounded-full bg-ra-line-strong transition-colors peer-checked:bg-ra-brand peer-focus-visible:ring-2 peer-focus-visible:ring-ra-brand after:absolute after:top-[3px] after:left-[3px] after:w-[22px] after:h-[22px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-[18px]"
      />
    </label>
  );
}
export { Switch };

/** The category field: opens a sheet to pick one, or create one on the spot. */
export function CategoryPicker({ categoryId, onSelect, label = "Product Category" }: { categoryId: string | null; onSelect: (id: string | null) => void; label?: string }) {
  const b = useBusiness();
  const categories = useCategories();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = categories.find((c) => c.id === categoryId);

  const create = async (raw?: string) => {
    const clean = (raw ?? name).trim();
    if (!clean) return showToast("Please enter a category name", undefined, "danger");
    const existing = categories.find((c) => c.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) {
      onSelect(existing.id);
      setName("");
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const row = { id: newId(), business_id: b.business.id, name: clean, created_at: now, updated_at: now };
      await submitBatch({ id: newId(), kind: "category", steps: [{ op: "insert", table: "categories", row }], summary: `Category ${clean} created`, createdAt: now }, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      onSelect(row.id);
      setName("");
      setOpen(false);
      showToast("Category created", `Assigned to "${clean}"`);
    } catch (err) {
      showToast("Could not create category", dbMessage(err as { message?: string }), "danger");
    } finally {
      setBusy(false);
    }
  };

  const unused = SUGGESTED_CATEGORIES.filter((s) => !categories.some((c) => c.name.trim().toLowerCase() === s.toLowerCase()));

  return (
    <div>
      <p className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">{label}</p>
      <button type="button" onClick={() => setOpen(true)} className={`${inputClass} flex items-center gap-2.5 text-left`}>
        <span className={`w-7 h-7 rounded-[9px] inline-flex items-center justify-center ${selected ? "bg-ra-brand-tint text-ra-brand-text" : "bg-ra-paper-deep text-ra-stone"}`}>
          <Icon name={selected ? "tag" : "folder"} size={14} />
        </span>
        <span className={`flex-1 truncate ${selected ? "" : "text-ra-stone"}`}>{selected ? selected.name : "General (No Category)"}</span>
        <Icon name="chevron-down" size={17} className="text-ra-stone" />
      </button>
      {open && (
        <Sheet title="Select Category" onClose={() => setOpen(false)}>
          <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Organize items for browsing and inventory filtering</p>
          <div className="rounded-[14px] bg-ra-paper-deep p-3 mb-3">
            <p className="text-[12.5px] font-semibold mb-2">Create new category</p>
            <div className="flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void create())} placeholder="e.g. Beverages, Snacks..." className={`${inputClass} min-h-[44px]`} />
              <Button disabled={!name.trim()} loading={busy} onClick={() => void create()}>
                + Add
              </Button>
            </div>
            {unused.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {unused.map((s) => (
                  <button key={s} type="button" onClick={() => void create(s)} className="px-2.5 py-1 rounded-full bg-ra-card border border-ra-line text-[12px] font-medium hover:bg-ra-wash">
                    + {s}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ul className="rounded-[14px] border border-ra-line overflow-hidden max-h-[320px] overflow-y-auto">
            {[{ id: null as string | null, name: "General (No Category)", products: b.products.filter((p) => !p.category_id).length }, ...categories.map((c) => ({ id: c.id as string | null, name: c.name, products: b.products.filter((p) => p.category_id === c.id).length }))].map((c) => (
              <li key={c.id ?? "general"} className="border-b border-ra-line-soft last:border-0">
                <button
                  type="button"
                  onClick={() => {
                    onSelect(c.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-ra-wash ${categoryId === c.id ? "bg-ra-accent-wash" : ""}`}
                >
                  <Icon name={c.id ? "tag" : "folder"} size={15} className="text-ra-stone" />
                  <span className="flex-1">
                    <span className="block text-[14.5px] font-medium">{c.name}</span>
                    <span className="block text-[12px] text-ra-stone">
                      {c.products} {c.products === 1 ? "product" : "products"}
                    </span>
                  </span>
                  {categoryId === c.id && <Icon name="check" size={17} className="text-ra-brand-text" />}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

/** Profit per unit and margin under the selling price (owners and managers). */
export function MarginLine({ cost, selling, isService }: { cost: number; selling: number; isService: boolean }) {
  if (selling > 0 && cost === 0 && !isService)
    return (
      <p className="flex items-center gap-1.5 rounded-[10px] bg-ra-paper-deep px-3 py-2 text-[12.5px] text-ra-stone">
        <Icon name="info" size={13} /> No cost price set (100% of selling price recorded as profit)
      </p>
    );
  if (!(selling > 0 && cost > 0)) return null;
  const m = calculateProfitMargin(cost, selling);
  if (m.status === "profit")
    return (
      <p className="flex items-center gap-1.5 rounded-[10px] bg-ra-green-tint px-3 py-2 text-[12.5px] font-medium text-ra-green-text ra-num">
        <Icon name="trending-up" size={14} /> +{naira(m.profitPerUnit)} profit/unit ({m.marginPercentage}% margin)
      </p>
    );
  if (m.status === "loss")
    return (
      <p className="flex items-center gap-1.5 rounded-[10px] bg-ra-red-tint px-3 py-2 text-[12.5px] font-medium text-ra-red-text ra-num">
        <Icon name="alert-triangle" size={14} /> Selling at a loss of {naira(Math.abs(m.profitPerUnit))}/unit ({Math.abs(m.marginPercentage)}% negative margin)
      </p>
    );
  return (
    <p className="flex items-center gap-1.5 rounded-[10px] bg-ra-paper-deep px-3 py-2 text-[12.5px] text-ra-graphite">
      <Icon name="minus-circle" size={14} /> Break-even (₦0.00 profit/unit)
    </p>
  );
}

export type CostStrategy = "weighted" | "new" | "old";

/** New stock at a different cost: average the two, use the new cost, or keep the old. */
export function CostStrategySelector({
  oldCost,
  newCost,
  currentStock,
  incomingQty,
  selected,
  onSelect,
  unit = "unit",
  fromPurchase,
}: {
  oldCost: number;
  newCost: number;
  currentStock: number;
  incomingQty: number;
  selected?: CostStrategy | null;
  onSelect: (cost: number, strategy: CostStrategy) => void;
  unit?: string;
  fromPurchase?: boolean;
}) {
  const u = unit.trim() || "unit";
  const both = currentStock > 0 && incomingQty > 0;
  const weighted = both ? calculateWeightedAverageCost({ currentStock, currentCostPrice: oldCost, addedQuantity: incomingQty, newUnitCost: newCost }) : newCost;
  const up = newCost > oldCost;
  const after = currentStock + incomingQty;
  const options: { key: CostStrategy; title: string; tag?: string; cost: number; detail: string; disabled?: boolean }[] = [
    {
      key: "weighted",
      title: "Average old and new",
      tag: "Recommended",
      cost: weighted,
      detail: both ? `Blends the ${count(currentStock)} you have with the ${count(incomingQty)} coming in, so profit figures stay steady.` : "Enter how many you are adding to use this.",
      disabled: !both,
    },
    { key: "new", title: "Use the new cost", cost: newCost, detail: `Values all ${after > 0 ? `${count(after)} ` : ""}${u} at ${naira(newCost)}. Best when the price has gone up for good.` },
    { key: "old", title: "Keep the old cost", cost: oldCost, detail: `Stock stays valued at ${naira(oldCost)}. The new price is still kept in the purchase history.` },
  ];
  return (
    <div className="rounded-[16px] border border-ra-line p-3.5 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center ${up ? "bg-ra-amber-tint text-ra-amber-text" : "bg-ra-blue-tint text-ra-blue-text"}`}>
          <Icon name={up ? "trending-up" : "trending-down"} size={16} />
        </span>
        <span>
          <span className="block text-[15px] font-semibold">Cost price {up ? "went up" : "went down"}</span>
          <span className="block text-[12.5px] text-ra-stone ra-num">
            {up ? "Up" : "Down"} {naira(Math.abs(newCost - oldCost))} per {u}. Choose how to value your stock.
          </span>
        </span>
      </div>
      <div className="grid grid-cols-2 rounded-[12px] bg-ra-paper-deep overflow-hidden">
        <div className="p-2.5">
          <p className="text-[11.5px] text-ra-stone">In stock now</p>
          <p className="text-[14px] font-semibold ra-num truncate">
            {count(currentStock)} {u}
          </p>
          <p className="text-[11.5px] text-ra-stone ra-num">at {naira(oldCost)} each</p>
        </div>
        <div className="p-2.5 border-l border-ra-line">
          <p className="text-[11.5px] text-ra-stone">{fromPurchase ? "Just bought" : "Adding"}</p>
          <p className="text-[14px] font-semibold ra-num truncate">{incomingQty > 0 ? `${count(incomingQty)} ${u}` : "New price"}</p>
          <p className="text-[11.5px] text-ra-stone ra-num">at {naira(newCost)} each</p>
        </div>
      </div>
      <div role="radiogroup" aria-label="Cost price" className="rounded-[12px] border border-ra-line overflow-hidden">
        {options.map((o) => {
          const on = selected === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={o.disabled}
              onClick={() => !on && onSelect(o.cost, o.key)}
              className={`w-full flex items-start gap-2.5 px-3 py-2.5 text-left border-b border-ra-line-soft last:border-0 disabled:opacity-50 ${on ? "bg-ra-accent-wash" : "hover:bg-ra-wash"}`}
            >
              <span className="w-5 pt-0.5">{on && <Icon name="check" size={18} className="text-ra-brand-text" />}</span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2">
                  <span className={`text-[14px] ${on ? "font-semibold" : "font-medium"}`}>{o.title}</span>
                  {o.tag && <span className="text-[10.5px] font-semibold uppercase tracking-[0.4px] text-ra-brand-text">{o.tag}</span>}
                </span>
                <span className="block text-[12px] text-ra-stone">{o.detail}</span>
              </span>
              <span className="text-[14px] font-semibold ra-num">{naira(o.cost)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const defaultPurchaseLink = (): PurchaseChoice => ({ record: true, supplierName: "", paidInFull: true });

/** "Record as a purchase" when stock goes up: supplier and paid in full. Staff see a note instead. */
export function PurchaseLinkFields({ value, onChange, quantity }: { value: PurchaseChoice; onChange: (v: PurchaseChoice) => void; quantity: number }) {
  const b = useBusiness();
  const linkingOn = useAppSettings().inventoryPurchaseSyncEnabled;
  const suppliers = useLoader(b.canManageStock ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  const suggestions = useMemo(() => {
    const q = value.supplierName.trim().toLowerCase();
    const list = suppliers.data ?? [];
    const matches = list.filter((s) => !q || s.name.toLowerCase().includes(q));
    if (q && matches.some((s) => s.name.toLowerCase() === q)) return [];
    return matches.slice(0, 4);
  }, [suppliers.data, value.supplierName]);
  if (!linkingOn || !(quantity > 0)) return null;
  if (!b.canManageStock) return <p className="text-[12.5px] leading-[17px] text-ra-stone -mt-1">This restock is also added to the purchase records at the saved cost price.</p>;
  return (
    <div className="rounded-[16px] border border-ra-line p-3.5 flex flex-col gap-3">
      <Switch label="Record as a purchase" description="Adds it to purchase history, so stock and purchases always match." value={value.record} onChange={(record) => onChange({ ...value, record })} />
      {value.record && (
        <>
          <Field id="pl-sup" label="Supplier (optional)" className="mb-0">
            <TextInput id="pl-sup" value={value.supplierName} onChange={(e) => onChange({ ...value, supplierName: e.target.value })} placeholder="Who did you buy it from?" autoCapitalize="words" />
          </Field>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 -mt-1">
              {suggestions.map((s) => (
                <button key={s.id} type="button" onClick={() => onChange({ ...value, supplierName: s.name })} className="h-8 px-3 rounded-full bg-ra-card border border-ra-line text-[13px] font-medium hover:bg-ra-wash">
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <Switch label="Paid in full" description={value.paidInFull ? "Recorded as paid." : "Recorded as owed to the supplier."} value={value.paidInFull} onChange={(paidInFull) => onChange({ ...value, paidInFull })} />
        </>
      )}
    </div>
  );
}

/** Details, pricing and stock, in the phone's order (stock first when restocking). */
export function ProductFields(p: {
  name: string;
  onName: (v: string) => void;
  unit: string;
  onUnit: (v: string) => void;
  categoryId: string | null;
  onCategory: (id: string | null) => void;
  cost: string;
  onCost: (v: string) => void;
  costExtra?: React.ReactNode;
  costLabel?: string;
  selling: string;
  onSelling: (v: string) => void;
  sellingExtra?: React.ReactNode;
  reorder: string;
  onReorder: (v: string) => void;
  qty: string;
  onQty: (v: string) => void;
  qtyLabel: string;
  qtyHint: string;
  qtyExtra?: React.ReactNode;
  qtyFirst?: boolean;
  isService: boolean;
  onService: (v: boolean) => void;
  barcode?: string;
  onBarcode?: (v: string) => void;
  onScan?: () => void;
  canSetCost: boolean;
}) {
  const preset = PRODUCT_UNITS.some((u) => u.value === p.unit);
  const selectedUnit = preset ? p.unit : CUSTOM_UNIT;
  const cleanUnit = p.unit.trim() || "unit";
  const stock = !p.isService ? (
    <section>
      <SectionTitle>{p.qtyFirst ? "Incoming stock" : "Stock"}</SectionTitle>
      <Card>
        <div className={`flex flex-col gap-3.5 ${p.qtyFirst ? "" : "@[520px]:grid @[520px]:grid-cols-2 @[520px]:gap-4"}`}>
          <Field id="pf-qty" label={p.qtyLabel} hint={p.qtyHint} className="mb-0">
            <input id="pf-qty" inputMode="decimal" value={p.qty} onChange={(e) => p.onQty(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0" autoFocus={p.qtyFirst} className={`${inputClass} ra-num`} />
          </Field>
          {!p.qtyFirst && (
            <Field id="pf-reorder" label="Reorder Alert Level" hint="You'll receive a low-stock alert when quantity reaches this number." className="mb-0">
              <input id="pf-reorder" inputMode="decimal" value={p.reorder} onChange={(e) => p.onReorder(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="5" className={`${inputClass} ra-num`} />
            </Field>
          )}
        </div>
        {p.qtyExtra}
      </Card>
    </section>
  ) : null;
  return (
    <div className="flex flex-col gap-5 mb-5">
      {p.qtyFirst ? stock : null}
      <section>
        <SectionTitle>Details</SectionTitle>
        <Card>
          <Field id="pf-name" label="Product or Service Name" required className="mb-0">
            <TextInput id="pf-name" value={p.name} onChange={(e) => p.onName(e.target.value)} maxLength={120} placeholder="e.g. Indomie Noodles, Haircut" />
          </Field>
          <div className="flex flex-col gap-3.5 @[520px]:grid @[520px]:grid-cols-2 @[520px]:gap-4">
            <Field id="pf-unit" label="Unit of Measurement" required className="mb-0">
              <select id="pf-unit" value={selectedUnit} onChange={(e) => p.onUnit(e.target.value === CUSTOM_UNIT ? "" : e.target.value)} className={inputClass}>
                {PRODUCT_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
                <option value={CUSTOM_UNIT}>Custom unit</option>
              </select>
            </Field>
            <CategoryPicker categoryId={p.categoryId} onSelect={p.onCategory} />
          </div>
          {selectedUnit === CUSTOM_UNIT && (
            <Field id="pf-cu" label="Custom Unit Name" required hint="This unit will be saved with the product." className="mb-0">
              <TextInput id="pf-cu" value={p.unit} onChange={(e) => p.onUnit(e.target.value)} maxLength={30} placeholder="e.g. crate, bundle, plate" />
            </Field>
          )}
          {p.onBarcode && (
            <Field id="pf-bc" label="Barcode / SKU (Optional)" className="mb-0">
              <div className="relative">
                <TextInput id="pf-bc" value={p.barcode ?? ""} onChange={(e) => p.onBarcode!(e.target.value)} maxLength={80} placeholder="Scan or type barcode" className="pr-[86px]" />
                {p.onScan && (
                  <button type="button" onClick={p.onScan} className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 px-2.5 inline-flex items-center gap-1 rounded-[10px] bg-ra-paper-deep text-[12px] font-medium hover:bg-ra-line-soft">
                    <Icon name="maximize" size={15} /> Scan
                  </button>
                )}
              </div>
            </Field>
          )}
          <Switch label="This is a service" description="Services are listed in sales but do not require inventory tracking." value={p.isService} onChange={p.onService} />
        </Card>
      </section>
      <section>
        <SectionTitle>Pricing</SectionTitle>
        <Card>
          <div className={`flex flex-col gap-3.5 ${p.canSetCost ? "@[520px]:grid @[520px]:grid-cols-2 @[520px]:gap-4" : ""}`}>
            {p.canSetCost && (
              <Field id="pf-cost" label={p.costLabel ?? `Cost Price per ${cleanUnit}`} className="mb-0">
                <MoneyInput id="pf-cost" value={p.cost} onChange={p.onCost} />
              </Field>
            )}
            <Field id="pf-sell" label={`Selling Price per ${cleanUnit}`} required className="mb-0">
              <MoneyInput id="pf-sell" value={p.selling} onChange={p.onSelling} />
            </Field>
          </div>
          {p.canSetCost && p.costExtra}
          {p.sellingExtra}
        </Card>
      </section>
      {!p.qtyFirst ? stock : null}
    </div>
  );
}

/** Wide screens: the product as Stock and sales will show it, with its margin. */
export function ProductPreview({ name, unit, selling, cost, qty, isService, className = "" }: { name: string; unit: string; selling: string; cost?: string; qty?: string; isService: boolean; className?: string }) {
  const sell = parseFloat(selling) || 0;
  const c = parseFloat(cost ?? "") || 0;
  const q = parseFloat(qty ?? "") || 0;
  const u = unit.trim() || "unit";
  return (
    <section className={`rounded-[20px] bg-ra-card border border-ra-line p-4 ${className}`}>
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone mb-3">Preview</h2>
      <p className="text-[17px] font-semibold tracking-[-0.3px] truncate">{name.trim() || "New product"}</p>
      <p className="text-[13px] text-ra-stone">{isService ? "Service" : `Sold per ${u}`}</p>
      <p className="text-[30px] font-semibold tracking-[-1px] ra-num mt-3">
        {naira(sell)}
        <span className="text-[14px] font-normal text-ra-stone tracking-normal"> / {u}</span>
      </p>
      {cost !== undefined && cost !== "" && <div className="mt-3"><MarginLine cost={c} selling={sell} isService={isService} /></div>}
      {!isService && q > 0 && (
        <p className="mt-3 text-[13.5px] text-ra-graphite ra-num">
          Opening stock: <strong className="text-ra-ink">{count(q)} {u}</strong>
          {c > 0 ? ` · worth ${naira(c * q)} at cost` : ""}
        </p>
      )}
    </section>
  );
}

/** A yes/no question before saving (the phone's Alert with two buttons). */
export function ConfirmSheet({
  title,
  body,
  cancel,
  confirm,
  danger,
  onCancel,
  onConfirm,
  icon,
}: {
  title: string;
  body: React.ReactNode;
  cancel: string;
  confirm: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  icon?: IconName;
}) {
  return (
    <Sheet title={title} onClose={onCancel}>
      <div className="flex items-start gap-3 mb-5">
        {icon && <Icon name={icon} size={20} className={danger ? "text-ra-red-text mt-0.5" : "text-ra-amber-text mt-0.5"} />}
        <div className="text-[15px] text-ra-graphite whitespace-pre-line">{body}</div>
      </div>
      <div className="flex gap-2.5">
        <Button variant="secondary" full onClick={onCancel}>
          {cancel}
        </Button>
        <Button variant={danger ? "danger" : "primary"} full onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </Sheet>
  );
}
