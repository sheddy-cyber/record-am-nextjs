"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { editCopyKey } from "@/components/app/SaleActions";
import { useBusiness } from "@/components/app/Business";
import { CustomerFields, MoneyInput, Segmented } from "@/components/app/fields";
import BarcodeScanner, { type ScanFeedback } from "@/components/app/BarcodeScanner";
import { AccountPicker, usePaymentAccounts } from "@/components/app/PaymentAccounts";
import { LoadError } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { count, naira, parseAmount } from "@/lib/format";
import { branchStock, fetchCustomers } from "@/lib/data/queries";
import { buildSale, buildSaleEdit, submitBatch } from "@/lib/data/save";
import { loadSaleToEdit, type SaleToEdit } from "@/lib/data/saleEdit";
import { useLoader } from "@/lib/data/useLoader";
import { SALE_PAYMENT_METHODS } from "@/lib/shared/constants";
import { cleanSaleNotes, getPaymentBreakdown, getSaleUnitOption, getSaleUnitOptions, usesCustomBundleSize } from "@/lib/shared/records";
import type { CartItem, PaymentMethod, Product, RevenueActivity } from "@/lib/shared/types";

const round = (n: number) => Number(n.toFixed(2));

interface Line {
  key: string;
  product: Product;
  quantity: string;
  unit: string;
  unitPrice: string;
  bundleSize: string;
}

/** A cart line as the phone stores it (CartItem). */
function toCartItem(line: Line): CartItem {
  const bundle = Math.max(1, parseAmount(line.bundleSize) || 1);
  const option = getSaleUnitOption(line.product, line.unit, bundle);
  const quantity = parseAmount(line.quantity);
  const unitPrice = parseAmount(line.unitPrice);
  return {
    product: line.product,
    quantity,
    stock_quantity: round(quantity * option.stockFactor),
    sale_unit: option.value,
    unit_price: unitPrice,
    discount_amount: 0,
    total_price: round(quantity * unitPrice),
    bundle_size: usesCustomBundleSize(line.product) ? bundle : undefined,
    base_sale_unit: line.product.unit,
    uses_custom_bundle: usesCustomBundleSize(line.product),
  };
}

/**
 * More paid than the price: what was paid is the sale (there is no change), as the
 * phone's sale form saves "Extra paid". Each line's total goes up in proportion
 * (the last line takes the rounding), its price is that total over the quantity,
 * and there is no discount, so the receipt shows what was paid.
 */
function atAmountPaid(cart: CartItem[], paid: number): CartItem[] {
  const cartTotal = cart.reduce((s, i) => s + i.total_price, 0);
  const totalQuantity = cart.reduce((s, i) => s + i.quantity, 0);
  let remaining = round(paid);
  return cart.map((item, index) => {
    let itemTotal: number;
    if (index === cart.length - 1) itemTotal = remaining;
    else {
      itemTotal = round(cartTotal > 0 ? (item.total_price / cartTotal) * paid : (item.quantity / (totalQuantity || 1)) * paid);
      remaining = round(remaining - itemTotal);
    }
    const unitPrice = item.quantity > 0 ? round(itemTotal / item.quantity) : item.unit_price;
    return { ...item, unit_price: unitPrice, total_price: itemTotal, discount_amount: 0 };
  });
}

const priceFor = (product: Product, unit: string, bundle: number) =>
  String(round(Number(product.selling_price ?? 0) * getSaleUnitOption(product, unit, bundle).stockFactor));

export default function NewSalePage() {
  const b = useBusiness();
  const customers = useLoader(`customers:${b.business.id}`, () => fetchCustomers(b.business.id));
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [paid, setPaid] = useState("");
  const [cash, setCash] = useState("");
  const [transfer, setTransfer] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [accountId, setAccountId] = useState("");
  const [bankName, setBankName] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const accounts = usePaymentAccounts();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; total: number; owed: number; queued: boolean } | null>(null);
  const router = useRouter();

  // Edit mode (/app/sales/new?edit=<sale id>), as the phone's record-sale screen.
  const [editId, setEditId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SaleToEdit | null>(null);
  const [editProblem, setEditProblem] = useState<string | null>(null);
  /** A product to start the cart with (/app/sales/new?product=<id>). */
  const [prefillId, setPrefillId] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("edit");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (id) setEditId(id);
    // "Record sale" from a customer's page fills them in.
    else if (params.get("customer")) {
      setCustomerName(params.get("customer") ?? "");
      setCustomerPhone(params.get("phone") ?? "");
    }
    // "Record sale" from a stock item starts the cart with one of it.
    if (!id && params.get("product")) setPrefillId(params.get("product"));
  }, []);
  const productsReady = !b.productsLoading;
  useEffect(() => {
    if (!prefillId || !productsReady) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefillId(null);
    const product = b.products.find((p) => p.id === prefillId && p.is_active);
    if (!product) return;
    if (!product.is_service && branchStock(product, b.branch.id) <= 0) return setError(`${product.name} is out of stock.`);
    setLines((ls) =>
      ls.some((l) => l.product.id === product.id)
        ? ls
        : [...ls, { key: crypto.randomUUID(), product, quantity: "1", unit: product.unit, unitPrice: priceFor(product, product.unit, 1), bundleSize: "1" }],
    );
  }, [prefillId, productsReady, b.products, b.branch.id]);
  useEffect(() => {
    if (!editId || !productsReady || editing) return;
    let copy: RevenueActivity | null = null;
    try {
      copy = JSON.parse(sessionStorage.getItem(editCopyKey(editId)) ?? "null");
    } catch {
      copy = null;
    }
    let alive = true;
    loadSaleToEdit(editId, b.includeCosts, copy)
      .then((found) => {
        if (!alive) return;
        const s = found.sale;
        if (s.payment_status === "forgiven") return setEditProblem("This sale's debt was forgiven, so it can't be changed.");
        const next: Line[] = [];
        for (const item of s.items ?? []) {
          const product = b.products.find((p) => p.id === item.product_id);
          if (!product) return setEditProblem("A product in this sale has been deleted, so the sale can't be changed here.");
          const qty = Number(item.quantity) || 1;
          next.push({
            key: crypto.randomUUID(),
            product,
            quantity: String(qty),
            unit: product.unit,
            unitPrice: String(item.unit_price ?? round(Number(item.total_price ?? 0) / qty)),
            bundleSize: "1",
          });
        }
        if (next.length === 0) return setEditProblem("This sale's items couldn't be loaded.");
        setLines(next);
        setDiscount(Number(s.discount_amount ?? 0) > 0 ? String(s.discount_amount) : "");
        setMethod(s.payment_method ?? "cash");
        if (s.payment_method === "mixed") {
          const split = getPaymentBreakdown(s);
          setCash(split.cash > 0 ? String(split.cash) : "");
          setTransfer(split.transfer > 0 ? String(split.transfer) : "");
        }
        setPaid(Number(s.amount_paid ?? 0) >= Number(s.total_amount) ? "" : String(s.amount_paid ?? 0));
        setCustomerName(s.customer_name && s.customer_name !== "Walk-in Customer" ? s.customer_name : "");
        setCustomerPhone(s.customer_phone ?? "");
        setNotes(cleanSaleNotes(s.notes));
        setEditing(found);
      })
      .catch((err) => alive && setEditProblem(dbMessage(err as { message?: string }, "This sale couldn't be loaded.")));
    return () => {
      alive = false;
    };
  }, [editId, productsReady, editing, b.products, b.includeCosts]);
  const paidSince = editing?.paidSince ?? 0;
  /** Stock this sale holds now, which an edit hands back first. */
  const heldBySale = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of editing?.sale.items ?? []) if (i.product_id) m.set(i.product_id, (m.get(i.product_id) ?? 0) + Number(i.quantity));
    return m;
  }, [editing]);

  const sellable = useMemo(() => b.products.filter((p) => p.is_active), [b.products]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? sellable.filter((p) => p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode === query.trim())
      : sellable;
    return list.slice(0, 60);
  }, [query, sellable]);

  const cart = useMemo(() => lines.map(toCartItem), [lines]);
  const subtotal = round(cart.reduce((s, i) => s + i.total_price, 0));
  const discountAmount = Math.min(subtotal, parseAmount(discount));
  /** What the items come to at the prices in the cart. */
  const price = round(Math.max(0, subtotal - discountAmount));
  const received = method === "mixed" ? parseAmount(cash) + parseAmount(transfer) : paid.trim() === "" ? price : parseAmount(paid);
  // More paid than the price is the sale: there is no change.
  const higher = price > 0 && received > price;
  const total = higher ? round(received) : price;
  const amountPaid = round(Math.min(total, received));
  const owed = round(Math.max(0, total - amountPaid - paidSince));
  const status = owed <= 0 ? "paid" : amountPaid + paidSince > 0 ? "partial" : "credit";

  const add = (product: Product) => {
    setError(null);
    if (!product.is_service && branchStock(product, b.branch.id) + (heldBySale.get(product.id) ?? 0) <= 0) {
      setError(`${product.name} is out of stock.`);
      return;
    }
    setLines((ls) => {
      const existing = ls.find((l) => l.product.id === product.id && l.unit === product.unit);
      if (existing) return ls.map((l) => (l === existing ? { ...l, quantity: String(parseAmount(l.quantity) + 1) } : l));
      return [...ls, { key: crypto.randomUUID(), product, quantity: "1", unit: product.unit, unitPrice: priceFor(product, product.unit, 1), bundleSize: "1" }];
    });
  };
  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  /** The phone's scan-to-cart: each code found adds one, or one more. */
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const feedback = (message: string, type: "success" | "error" = "success") => {
    clearTimeout(feedbackTimer.current);
    setScanFeedback({ message, type });
    feedbackTimer.current = setTimeout(() => setScanFeedback(null), 2800);
  };
  const onScan = (code: string) => {
    const clean = code.trim().toLowerCase();
    if (!clean) return;
    const product = sellable.find((p) => (p.barcode && p.barcode.trim().toLowerCase() === clean) || (p.sku && p.sku.trim().toLowerCase() === clean) || p.id.toLowerCase() === clean);
    if (!product) {
      navigator.vibrate?.([0, 80, 40, 80]);
      return feedback(`No product found for "${code.trim()}"`, "error");
    }
    const available = branchStock(product, b.branch.id) + (heldBySale.get(product.id) ?? 0);
    const existing = lines.find((l) => l.product.id === product.id && l.unit === product.unit);
    const next = existing ? parseAmount(existing.quantity) + 1 : 1;
    if (!product.is_service && (existing ? next > available : available <= 0)) {
      navigator.vibrate?.([0, 80, 40, 80]);
      return feedback(existing ? `Max stock reached: only ${count(available)} ${product.unit} available` : `Out of stock: ${product.name}`, "error");
    }
    add(product);
    feedback(existing ? `${product.name} (Qty: ${next})` : `Added: ${product.name}`);
  };

  /** Same check as the phone: never sell more than the branch has. */
  function stockProblem(): string | null {
    const need = new Map<string, number>();
    for (const item of cart) {
      if (item.product.is_service) continue;
      need.set(item.product.id, (need.get(item.product.id) ?? 0) + item.stock_quantity);
    }
    for (const [id, qty] of need) {
      const product = b.products.find((p) => p.id === id)!;
      const available = branchStock(product, b.branch.id) + (heldBySale.get(id) ?? 0);
      if (qty > available + 1e-9) return `Not enough stock: ${product.name} has ${count(available)} ${product.unit} available.`;
    }
    return null;
  }

  // An account only counts for money that went into one.
  const accountUsed = Boolean(accountId) && (method === "transfer" || method === "pos" || method === "mixed");

  async function save() {
    setError(null);
    if (cart.length === 0) return setError("Add at least one item.");
    if (cart.some((i) => i.quantity <= 0)) return setError("Each item needs a quantity above zero.");
    const problem = stockProblem();
    if (problem) return setError(problem);
    if (owed > 0 && !customerName.trim()) return setError("Add the customer's name so the amount owed is recorded against them.");
    const saleCart = higher ? atAmountPaid(cart, total) : cart;
    setBusy(true);
    if (editing) {
      try {
        await submitBatch(
          buildSaleEdit({
            original: editing.sale,
            paidSince,
            businessId: b.business.id,
            branchId: b.branch.id,
            userId: b.userId,
            cart: saleCart,
            customerName,
            customerPhone,
            customers: customers.data ?? [],
            paymentMethod: method,
            cashAmount: method === "mixed" ? parseAmount(cash) : undefined,
            transferAmount: method === "mixed" ? parseAmount(transfer) : undefined,
            paymentAccountId: accountUsed ? accountId : undefined,
            bankName: accountUsed ? bankName : undefined,
            notes: notes.trim() || undefined,
            subtotal: higher ? total : subtotal,
            discountAmount: higher ? 0 : discountAmount,
            totalAmount: total,
            amountPaid,
            amountOwed: owed,
          }),
          { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
        );
        try {
          sessionStorage.removeItem(editCopyKey(editing.sale.sale_id ?? editing.sale.id));
        } catch {
          /* ignore */
        }
        void b.reloadProducts();
        router.push("/app/sales");
      } catch (err) {
        setError(dbMessage(err as { message?: string }, "The changes couldn't be saved. Nothing was changed; try again."));
        setBusy(false);
      }
      return;
    }
    try {
      const batch = buildSale({
        businessId: b.business.id,
        branchId: b.branch.id,
        userId: b.userId,
        cart: saleCart,
        customerName,
        customerPhone,
        customers: customers.data ?? [],
        paymentMethod: method,
        cashAmount: method === "mixed" ? parseAmount(cash) : undefined,
        transferAmount: method === "mixed" ? parseAmount(transfer) : undefined,
        paymentAccountId: accountUsed ? accountId : undefined,
        bankName: accountUsed ? bankName : undefined,
        notes: notes.trim() || undefined,
        subtotal: higher ? total : subtotal,
        discountAmount: higher ? 0 : discountAmount,
        totalAmount: total,
        amountPaid,
        amountOwed: owed,
        paymentStatus: status,
        dueDate: owed > 0 && dueDate ? dueDate : undefined,
      });
      const state = await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      setDone({ number: batch.saleNumber, total, owed, queued: state === "queued" });
      setLines([]);
      setDiscount("");
      setPaid("");
      setCash("");
      setTransfer("");
      setCustomerName("");
      setCustomerPhone("");
      setDueDate("");
      setNotes("");
      setAccountId("");
      setBankName("");
      void b.reloadProducts();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The sale couldn't be saved. Nothing was recorded; try again."));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="max-w-[480px] mx-auto pt-6 text-center">
        <span className="w-16 h-16 rounded-full bg-ra-green-tint text-ra-green-text inline-flex items-center justify-center mb-5">
          <Icon name="check" size={30} />
        </span>
        <h1 className="text-[28px] font-semibold tracking-[-0.8px]">Sale saved</h1>
        <p className="text-[16px] text-ra-graphite mt-2">
          {done.number} · <span className="ra-num">{naira(done.total)}</span>
          {done.owed > 0 ? (
            <>
              {" "}· <span className="text-ra-red-text ra-num">{naira(done.owed)} owed</span>
            </>
          ) : null}
        </p>
        {done.queued ? (
          <p className="text-[14px] text-ra-amber-text mt-2 inline-flex items-center gap-1.5">
            <Icon name="wifi-off" size={15} />{" "}Saved on this device. It will sync automatically when you&apos;re back online.
          </p>
        ) : (
          <p className="text-[14px] text-ra-stone mt-1">It shows on the phone app for this business too.</p>
        )}
        <div className="flex flex-col sm:flex-row gap-2.5 justify-center mt-8">
          <Button size="lg" icon="plus" onClick={() => setDone(null)}>
            New sale
          </Button>
          <ButtonLink href="/app/sales" variant="secondary" size="lg">
            See sales
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/app/sales" aria-label="Back to sales" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <div>
          <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">{editId ? "Edit sale" : "Record sale"}</h1>
          {editing ? <p className="text-[14px] text-ra-stone">Changing {editing.sale.reference}</p> : null}
        </div>
      </div>
      {editId && editProblem ? (
        <div className="max-w-[520px]">
          <Notice tone="danger">{editProblem}</Notice>
          <ButtonLink href="/app/sales" variant="secondary" className="mt-4">
            Back to sales
          </ButtonLink>
        </div>
      ) : editId && !editing ? (
        <p className="text-[15px] text-ra-stone">Loading the sale…</p>
      ) : (
        <>
      {editing?.fromDevice ? (
        <div className="mb-4 max-w-[720px]">
          <Notice tone="warning">You&apos;re offline, so this is the copy on this device. The change is sent when you&apos;re back online, and stock and balances are worked out then.</Notice>
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] 2xl:grid-cols-[minmax(0,1fr)_460px] gap-6 xl:gap-8 items-start pb-24 xl:pb-0">
        {/* Products */}
        <section aria-label="Products">
          <div className="relative mb-3">
            <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products by name, SKU or barcode"
              aria-label="Search products"
              className={`${inputClass} pl-11 pr-14`}
              autoFocus
            />
            <button type="button" onClick={() => setScanning(true)} aria-label="Scan barcode" className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-[11px] hover:bg-ra-wash">
              <Icon name="scan" size={19} />
            </button>
          </div>
          {b.productsError && <LoadError message="Couldn't refresh products." onRetry={b.reloadProducts} />}
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {b.productsLoading && <li className="px-4 py-6 text-[14px] text-ra-stone">Loading products…</li>}
            {!b.productsLoading && results.length === 0 && (
              <li className="px-4 py-6 text-[14px] text-ra-stone">
                {query ? "No product matches that." : "No products yet. Add stock first."}
                {query.trim() && (
                  <Link href={`/app/market-list?add=1&item=${encodeURIComponent(query.trim())}`} className="mt-3 flex items-center gap-1.5 font-medium text-ra-brand-text">
                    <Icon name="shopping-bag" size={16} /> Add &ldquo;{query.trim()}&rdquo; to market list
                  </Link>
                )}
              </li>
            )}
            {results.map((p) => {
              const stock = branchStock(p, b.branch.id);
              const out = !p.is_service && stock <= 0;
              return (
                <li key={p.id} className="border-b border-ra-line-soft last:border-0">
                  <button
                    type="button"
                    onClick={() => add(p)}
                    disabled={out}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-ra-wash disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium truncate">{p.name}</span>
                      <span className={`block text-[13px] ra-num ${out ? "text-ra-red-text" : stock <= Number(p.reorder_level ?? 5) && !p.is_service ? "text-ra-amber-text" : "text-ra-stone"}`}>
                        {p.is_service ? "Service" : out ? "Out of stock" : `${count(stock)} ${p.unit} in stock`}
                      </span>
                    </span>
                    <span className="text-[15px] font-semibold ra-num">{naira(p.selling_price)}</span>
                    <span className="w-8 h-8 rounded-[10px] bg-ra-paper-deep inline-flex items-center justify-center">
                      <Icon name="plus" size={18} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Cart and payment */}
        <section id="checkout" aria-label="Sale" className="xl:sticky xl:top-6 xl:max-h-[calc(100dvh-48px)] xl:overflow-y-auto rounded-[22px] bg-ra-card border border-ra-line p-4 sm:p-5">
          <h2 className="text-[18px] font-semibold tracking-[-0.3px] mb-3">This sale</h2>
          {lines.length === 0 ? (
            <p className="text-[14px] text-ra-stone py-6 text-center rounded-[14px] bg-ra-paper-deep">Tap a product to add it.</p>
          ) : (
            <ul className="flex flex-col gap-3 mb-4">
              {lines.map((line) => {
                const options = getSaleUnitOptions(line.product, Math.max(1, parseAmount(line.bundleSize) || 1));
                const item = toCartItem(line);
                const needsBundle = usesCustomBundleSize(line.product) && line.unit !== line.product.unit;
                return (
                  <li key={line.key} className="rounded-[14px] bg-ra-paper-deep p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[15px] font-medium">{line.product.name}</p>
                      <button type="button" aria-label={`Remove ${line.product.name}`} onClick={() => setLines((ls) => ls.filter((l) => l.key !== line.key))} className="w-8 h-8 -mt-1 -mr-1 inline-flex items-center justify-center rounded-[9px] text-ra-stone hover:text-ra-red-text">
                        <Icon name="x" size={18} />
                      </button>
                    </div>
                    <div className="grid grid-cols-[1fr_1fr] gap-2 mt-2">
                      <label className="text-[12.5px] text-ra-stone">
                        Quantity
                        <input inputMode="decimal" value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value.replace(/[^0-9.]/g, "") })} className={`${inputClass} min-h-11 mt-1 ra-num`} />
                      </label>
                      <label className="text-[12.5px] text-ra-stone">
                        Price each
                        <input inputMode="decimal" value={line.unitPrice} onChange={(e) => update(line.key, { unitPrice: e.target.value.replace(/[^0-9.]/g, "") })} className={`${inputClass} min-h-11 mt-1 ra-num`} />
                      </label>
                      {options.length > 1 && (
                        <label className="text-[12.5px] text-ra-stone">
                          Sold by
                          <select
                            value={line.unit}
                            onChange={(e) => update(line.key, { unit: e.target.value, unitPrice: priceFor(line.product, e.target.value, Math.max(1, parseAmount(line.bundleSize) || 1)) })}
                            className={`${inputClass} min-h-11 mt-1`}
                          >
                            {options.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {needsBundle && (
                        <label className="text-[12.5px] text-ra-stone">
                          Units per {line.product.unit}
                          <input
                            inputMode="numeric"
                            value={line.bundleSize}
                            onChange={(e) => {
                              const v = e.target.value.replace(/[^0-9]/g, "");
                              update(line.key, { bundleSize: v, unitPrice: priceFor(line.product, line.unit, Math.max(1, parseAmount(v) || 1)) });
                            }}
                            className={`${inputClass} min-h-11 mt-1 ra-num`}
                          />
                        </label>
                      )}
                    </div>
                    <p className="text-right text-[14px] font-semibold ra-num mt-2">{naira(item.total_price)}</p>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-col gap-4">
            <Field id="discount" label="Discount (optional)">
              <MoneyInput id="discount" value={discount} onChange={setDiscount} />
            </Field>
            <div className="flex items-baseline justify-between -mt-1">
              <span className="text-[15px] text-ra-graphite">Total</span>
              <span className="text-[26px] font-semibold tracking-[-0.6px] ra-num">{naira(total)}</span>
            </div>

            <div>
              <p className="text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">Payment</p>
              <Segmented label="Payment method" value={method} onChange={setMethod} options={SALE_PAYMENT_METHODS} />
            </div>
            {method === "mixed" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field id="cash" label="Cash" className="mb-0">
                  <MoneyInput id="cash" value={cash} onChange={setCash} />
                </Field>
                <Field id="transfer" label="Transfer" className="mb-0">
                  <MoneyInput id="transfer" value={transfer} onChange={setTransfer} />
                </Field>
              </div>
            ) : (
              <Field id="paid" label="Customer paid" hint="Leave empty if they paid in full." className="mb-0">
                <MoneyInput id="paid" value={paid} onChange={setPaid} placeholder={String(total)} />
              </Field>
            )}
            {(method === "transfer" || method === "pos" || method === "mixed") && (
              <AccountPicker
                method={method}
                accounts={accounts}
                value={accountId}
                onChange={(id, name) => {
                  setAccountId(id);
                  setBankName(name);
                }}
              />
            )}
            {paidSince > 0 && (
              <Notice tone="info">
                {naira(paidSince)}{" "}has been paid on this sale&apos;s debt since it was made. That still counts towards it.
              </Notice>
            )}
            {higher && (
              <Notice tone="success">
                {naira(received)} paid is more than the {naira(price)} price, so the sale is {naira(received)}. The prices go up to match on the record and the receipt.
              </Notice>
            )}
            {owed > 0 && (
              <Notice tone="warning">
                {naira(owed)} will be owed{status === "credit" ? " (sold on credit)" : ""}. Add the customer below.
              </Notice>
            )}

            <CustomerFields
              customers={customers.data ?? []}
              name={customerName}
              phone={customerPhone}
              onName={setCustomerName}
              onPhone={setCustomerPhone}
              required={owed > 0}
            />
            {owed > 0 && !editId && (
              <Field id="due" label="Pay back by (optional)" className="mb-0">
                <input id="due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} />
              </Field>
            )}
            <Field id="notes" label="Note (optional)" className="mb-0">
              <input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} className={inputClass} />
            </Field>

            {error && <Notice tone="danger">{error}</Notice>}
            <Button size="lg" full loading={busy} disabled={lines.length === 0} onClick={save}>
              {editId ? "Save changes" : "Complete sale"} · {naira(total)}
            </Button>
          </div>
        </section>
      </div>

      {/* Phone: jump to the checkout */}
      {lines.length > 0 && (
        <a
          href="#checkout"
          className="xl:hidden fixed left-4 right-4 lg:left-[296px] lg:right-8 bottom-[calc(70px+env(safe-area-inset-bottom))] lg:bottom-6 z-20 flex items-center justify-between rounded-[16px] bg-ra-ink text-ra-on-ink px-5 h-14 shadow-[0_8px_24px_rgba(0,18,25,0.18)]"
        >
          <span className="text-[15px] font-medium">
            {lines.length} {lines.length === 1 ? "item" : "items"}
          </span>
          <span className="text-[16px] font-semibold ra-num">{naira(total)} · Checkout</span>
        </a>
      )}
        </>
      )}
      {scanning && (
        <BarcodeScanner
          title="Scan to add to the sale"
          subtitle="Each barcode adds one; scan again for more"
          keepOpenOnScan
          doneButtonLabel="Done scanning"
          scanFeedback={scanFeedback}
          onClose={() => setScanning(false)}
          onScan={onScan}
        />
      )}
    </>
  );
}
