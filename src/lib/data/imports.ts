"use client";

// Importing a stock list or past sales from a spreadsheet, as the phone's
// import screens do (app/(app)/import-stock.tsx, import-sales.tsx): columns
// are found by their names, each row is checked, then everything is saved
// through the same batches as the rest of the web app.
import { cleanNumber, cleanString, columnFinder, hasNumber, type SheetRow } from "@/lib/client/spreadsheet";
import type { CartItem, Category, Customer, PaymentMethod, PaymentStatus, Product, Supplier } from "@/lib/shared/types";
import { localDateString } from "./queries";
import { buildSale, newId, purchaseProblem, type Batch, type PurchaseChoice, type Step } from "./save";

const round = (n: number) => Number(Number(n).toFixed(2));
const norm = (s: string) => cleanString(s).toLowerCase();
const nowIso = () => new Date().toISOString();

// ─── Stock list ─────────────────────────────────────────────────────────────

export const STOCK_TEMPLATE = {
  headers: ["Product Name", "Category", "Unit", "Cost Price", "Selling Price", "Quantity", "Reorder Level", "Barcode"],
  rows: [
    ["Golden Penny Spaghetti 500g", "Food & Provisions", "pack", 850, 1000, 50, 10, "893456789012"],
    ["Peak Milk Tin 160g", "Food & Provisions", "tin", 600, 750, 30, 8, "893456789013"],
    ["Dano Powdered Milk 400g", "Food & Provisions", "sachet", 1500, 1800, 20, 5, ""],
    ["Ariel Detergent 400g", "Household", "pack", 900, 1100, 25, 5, ""],
    ["Paracetamol 500mg (10 tabs)", "Health & Chemist", "card", 200, 300, 100, 20, ""],
  ] as (string | number)[][],
  widths: [30, 20, 12, 14, 14, 12, 14, 18],
};

export interface StockRow {
  row: number;
  name: string;
  categoryName?: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  barcode?: string;
  status: "valid" | "warning" | "error";
  message?: string;
  existing?: Product;
}

export function readStockRows(rows: SheetRow[], products: Product[]): StockRow[] {
  if (!rows.length) return [];
  const find = columnFinder(rows);
  const nameKey = find("product name", "product", "item name", "item", "title", "name", "description");
  const categoryKey = find("category", "cat", "dept", "department", "group");
  const unitKey = find("unit", "uom", "measurement", "measure", "unit of measure");
  const costKey = find("cost price", "cost", "buying price", "buy price", "purchase price");
  const sellingKey = find("selling price", "price", "sale price", "sell price", "rate");
  const qtyKey = find("quantity", "qty", "stock", "opening stock", "opening quantity", "count");
  const reorderKey = find("reorder level", "reorder", "min stock", "alert level");
  const barcodeKey = find("barcode", "upc", "ean", "code", "sku");
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  const byBarcode = new Map(products.filter((p) => p.barcode).map((p) => [p.barcode!.trim().toLowerCase(), p]));
  const seen = new Map<string, number>();

  return rows.map((r, i) => {
    const name = cleanString(nameKey ? r[nameKey] : "");
    const sellingPrice = cleanNumber(sellingKey ? r[sellingKey] : 0);
    const costPrice = cleanNumber(costKey ? r[costKey] : 0);
    const barcode = cleanString(barcodeKey ? r[barcodeKey] : "") || undefined;
    const existing = byName.get(norm(name)) ?? (barcode ? byBarcode.get(barcode.toLowerCase()) : undefined);
    const out: StockRow = {
      row: i + 2,
      name,
      categoryName: cleanString(categoryKey ? r[categoryKey] : "") || undefined,
      unit: cleanString(unitKey ? r[unitKey] : "") || "piece",
      costPrice,
      sellingPrice,
      quantity: Math.max(0, cleanNumber(qtyKey ? r[qtyKey] : 0)),
      reorderLevel: cleanNumber(reorderKey ? r[reorderKey] : 5) || 5,
      barcode,
      status: "valid",
      existing,
    };
    if (!name) Object.assign(out, { status: "error", message: "Missing product name" });
    else if (seen.has(norm(name))) Object.assign(out, { status: "error", message: `Same product as row ${seen.get(norm(name))}` });
    else if (sellingPrice <= 0) Object.assign(out, { status: "error", message: "Selling price is required and must be above 0" });
    else if (costPrice <= 0) Object.assign(out, { status: "warning", message: "Cost price is 0 (100% profit recorded)" });
    if (name && !seen.has(norm(name))) seen.set(norm(name), out.row);
    return out;
  });
}

/**
 * The stock list as batches (a batch holds at most 200 steps): missing
 * categories, new products with opening stock, extra stock for products you
 * already have, and one purchase for all of it when chosen.
 */
export function buildStockImport(input: {
  businessId: string;
  branchId: string;
  userId: string;
  rows: StockRow[];
  addToExisting: boolean;
  categories: Category[];
  purchase: PurchaseChoice;
  suppliers: Supplier[];
}): { batches: Batch[]; created: number; restocked: number; skipped: number } {
  const timestamp = nowIso();
  const catIds = new Map(input.categories.map((c) => [norm(c.name), c.id]));
  const first: Step[] = [];
  for (const r of input.rows) {
    if (!r.categoryName || r.existing || catIds.has(norm(r.categoryName))) continue;
    const id = newId();
    catIds.set(norm(r.categoryName), id);
    first.push({ op: "insert", table: "categories", row: { id, business_id: input.businessId, name: r.categoryName, created_at: timestamp } });
  }

  const record = input.purchase.record;
  const purchaseId = newId();
  const purchaseNumber = `OFF-PUR-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
  const link = record ? { purchase_id: purchaseId, reference: purchaseNumber } : {};
  const bought: { productId: string; quantity: number; unitCost: number }[] = [];
  const groups: Step[][] = [];
  let created = 0;
  let restocked = 0;
  let skipped = 0;

  const movement = (productId: string, qty: number, cost: number, notes: string): Step => ({
    op: "insert",
    table: "stock_movements",
    row: {
      id: newId(),
      business_id: input.businessId,
      branch_id: input.branchId,
      product_id: productId,
      type: "stock_in",
      quantity: round(qty),
      unit_cost: cost > 0 ? round(cost) : null,
      total_cost: cost > 0 ? round(cost * qty) : null,
      notes,
      performed_by: input.userId,
      created_at: timestamp,
      ...link,
    },
  });

  for (const r of input.rows) {
    if (r.status === "error") continue;
    if (r.existing) {
      if (!input.addToExisting) {
        skipped += 1;
        continue;
      }
      restocked += 1;
      if (r.quantity <= 0) continue;
      const cost = r.costPrice > 0 ? r.costPrice : Number(r.existing.cost_price ?? 0);
      groups.push([
        { op: "stock", product_id: r.existing.id, branch_id: input.branchId, delta: round(r.quantity) },
        movement(r.existing.id, r.quantity, r.costPrice, "Imported from spreadsheet (restock)"),
      ]);
      bought.push({ productId: r.existing.id, quantity: r.quantity, unitCost: cost });
      continue;
    }
    const id = newId();
    created += 1;
    const steps: Step[] = [
      {
        op: "insert",
        table: "products",
        row: {
          id,
          business_id: input.businessId,
          category_id: r.categoryName ? (catIds.get(norm(r.categoryName)) ?? null) : null,
          name: r.name,
          unit: r.unit,
          cost_price: round(r.costPrice),
          selling_price: round(r.sellingPrice),
          reorder_level: r.reorderLevel,
          barcode: r.barcode ?? null,
          is_service: false,
          is_active: true,
          created_at: timestamp,
          updated_at: timestamp,
        },
      },
      // A stock row in this branch even at zero, as the phone's snapshot does.
      { op: "stock", product_id: id, branch_id: input.branchId, delta: round(r.quantity) },
    ];
    if (r.quantity > 0) {
      steps.push(movement(id, r.quantity, r.costPrice, "Imported opening stock from spreadsheet"));
      bought.push({ productId: id, quantity: r.quantity, unitCost: r.costPrice });
    }
    groups.push(steps);
  }

  // The whole import as one purchase, after every product exists.
  const last: Step[] = [];
  if (record && bought.length > 0) {
    const total = round(bought.reduce((s, b) => s + round(b.quantity * b.unitCost), 0));
    const paid = input.purchase.paidInFull ? total : 0;
    const owed = round(total - paid);
    const status: PaymentStatus = paid >= total ? "paid" : paid > 0 ? "partial" : "credit";
    const supplierName = input.purchase.supplierName.replace(/\s+/g, " ").trim();
    let supplierId: string | null = null;
    if (supplierName) {
      const known = input.suppliers.find((s) => norm(s.name) === norm(supplierName));
      supplierId = known?.id ?? newId();
      if (!known) last.push({ op: "supplier", row: { id: supplierId, business_id: input.businessId, name: supplierName, is_active: true, created_at: timestamp, updated_at: timestamp } });
    }
    const notes = `Imported from a spreadsheet (${bought.length} ${bought.length === 1 ? "item" : "items"})`;
    last.push({
      op: "insert",
      table: "purchases",
      row: {
        id: purchaseId,
        business_id: input.businessId,
        branch_id: input.branchId,
        supplier_id: supplierId,
        purchase_number: purchaseNumber,
        total_amount: total,
        discount_amount: 0,
        amount_paid: paid,
        amount_owed: owed,
        payment_status: status,
        notes,
        purchase_date: localDateString(),
        recorded_by: input.userId,
        created_at: timestamp,
        updated_at: timestamp,
      },
    });
    for (const b of bought)
      last.push({
        op: "insert",
        table: "purchase_items",
        row: { id: newId(), purchase_id: purchaseId, product_id: b.productId, quantity: round(b.quantity), unit_cost: round(b.unitCost), total_cost: round(b.quantity * b.unitCost), created_at: timestamp },
      });
    if (owed > 0)
      last.push({
        op: "insert",
        table: "supplier_debts",
        row: {
          id: newId(),
          business_id: input.businessId,
          supplier_id: supplierId,
          purchase_id: purchaseId,
          supplier_name: supplierName,
          original_amount: total,
          amount_paid: paid,
          balance: owed,
          status: status === "partial" ? "partial" : "outstanding",
          notes,
          created_at: timestamp,
          updated_at: timestamp,
        },
      });
  }

  // Pack into batches without splitting a product's steps.
  const MAX = 180;
  const packs: Step[][] = [first];
  for (const g of groups) {
    if (packs[packs.length - 1].length + g.length > MAX) packs.push([]);
    packs[packs.length - 1].push(...g);
  }
  for (let i = 0; i < last.length; i += MAX) {
    if (packs[packs.length - 1].length + Math.min(MAX, last.length - i) > MAX) packs.push([]);
    packs[packs.length - 1].push(...last.slice(i, i + MAX));
  }
  const batches = packs
    .filter((p) => p.length > 0)
    .map((steps, i, all) => ({
      id: newId(),
      kind: "stock_import",
      steps,
      summary: all.length > 1 ? `Stock import, part ${i + 1} of ${all.length}` : "Stock imported",
      createdAt: timestamp,
    }));
  return { batches, created, restocked, skipped };
}

export const stockImportProblem = (choice: PurchaseChoice) => purchaseProblem(choice);

// ─── Past sales ─────────────────────────────────────────────────────────────

export const SALES_TEMPLATE = {
  headers: ["Date", "Sale Number", "Product Name", "Quantity", "Unit Price", "Discount", "Total Amount", "Customer Name", "Customer Phone", "Payment Method", "Amount Paid", "Notes"],
  rows: [
    ["2026-10-15", "INV-1001", "Golden Penny Spaghetti 500g", 2, 1000, 0, 2000, "Tunde Bakare", "08031234567", "cash", 2000, "Paid on counter"],
    ["2026-10-15", "INV-1001", "Peak Milk Tin 160g", 3, 750, 50, 2200, "Tunde Bakare", "08031234567", "cash", 2200, "Combined receipt"],
    ["2026-10-16", "INV-1002", "Dano Powdered Milk 400g", 1, 1800, 0, 1800, "", "", "transfer", 1800, "Walk-in bank transfer"],
    ["2026-10-17", "INV-1003", "Ariel Detergent 400g", 4, 1100, 0, 4400, "Amaka Obi", "08098765432", "pos", 2000, "Balance owed 2400"],
  ] as (string | number)[][],
  widths: [13, 15, 28, 10, 12, 10, 14, 18, 15, 15, 14, 22],
};

export interface SaleRow {
  row: number;
  saleNumber: string;
  dateIso: string;
  dateLabel: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  amountPaid: number | null;
  creditHint: boolean;
  notes: string;
  status: "valid" | "warning" | "error";
  message?: string;
  product?: Product;
}

/** The phone's reading of a payment column: cash, transfer, POS, mixed, mobile money, or "credit". */
function paymentOf(raw: string): { method: PaymentMethod; credit: boolean } {
  const l = raw.trim().toLowerCase();
  if (!l) return { method: "cash", credit: false };
  if (/credit|unpaid|debt/.test(l)) return { method: "cash", credit: true };
  if (/mix|split/.test(l)) return { method: "mixed", credit: false };
  if (/pos|card|terminal|atm/.test(l)) return { method: "pos", credit: false };
  if (/transfer|bank|opay|palmpay|moniepoint|kuda/.test(l)) return { method: "transfer", credit: false };
  if (/mobile|momo|ussd/.test(l)) return { method: "mobile_money", credit: false };
  if (l.includes("cash")) return { method: "cash", credit: false };
  return { method: "other", credit: false };
}

const dayLabel = (d: Date) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(d);
const noon = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);

/** Dates as the phone reads them: real dates, Excel day numbers, 2026-10-15, 15/10/2026. Noon, so no time zone moves the day. */
function dateOf(raw: unknown): { iso: string; label: string; ok: boolean } {
  const done = (d: Date) => ({ iso: d.toISOString(), label: dayLabel(d), ok: true });
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return done(noon(raw.getFullYear(), raw.getMonth() + 1, raw.getDate()));
  if (typeof raw === "number" && raw > 20000 && raw < 100000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86400000);
    return done(noon(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()));
  }
  const text = cleanString(raw);
  if (text) {
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
    if (iso) return done(noon(+iso[1], +iso[2], +iso[3]));
    const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(text);
    if (slash) {
      const a = +slash[1];
      const b = +slash[2];
      let y = +slash[3];
      if (y < 100) y += 2000;
      // Day first (Nigeria), unless the numbers say otherwise.
      const day = a > 12 ? a : b > 12 ? b : a;
      const month = a > 12 ? b : b > 12 ? a : b;
      return done(noon(y, month, day));
    }
    const any = new Date(text);
    if (!Number.isNaN(any.getTime())) return done(noon(any.getFullYear(), any.getMonth() + 1, any.getDate()));
  }
  const now = new Date();
  return { iso: now.toISOString(), label: dayLabel(now), ok: false };
}

export function readSaleRows(rows: SheetRow[], products: Product[], autoCreate: boolean): SaleRow[] {
  if (!rows.length) return [];
  const find = columnFinder(rows);
  const dateKey = find("date", "sale date", "transaction date", "created at", "day", "time");
  const numberKey = find("sale number", "receipt number", "receipt", "invoice number", "invoice", "reference", "ref", "order id", "bill no");
  const productKey = find("product name", "product", "item name", "item", "description", "goods", "service");
  const qtyKey = find("quantity", "qty", "units", "count", "pcs");
  const priceKey = find("unit price", "selling price", "price", "rate");
  const discountKey = find("discount", "discount amount", "rebate");
  const totalKey = find("total amount", "total", "line total", "subtotal", "amount");
  const customerKey = find("customer name", "customer", "client", "buyer");
  const phoneKey = find("customer phone", "phone", "mobile", "tel");
  const methodKey = find("payment method", "method", "payment mode", "mode", "channel", "paid via", "payment type", "payment");
  const paidKey = find("amount paid", "paid", "deposit");
  const notesKey = find("notes", "note", "remark", "remarks", "comment");
  const stamp = localDateString().replace(/-/g, "");
  const byName = new Map(products.map((p) => [norm(p.name), p]));

  return rows.map((r, i) => {
    const productName = cleanString(productKey ? r[productKey] : "");
    const rawDate = dateKey ? r[dateKey] : "";
    const date = dateOf(rawDate);
    const quantity = qtyKey && hasNumber(r[qtyKey]) ? cleanNumber(r[qtyKey]) : 1;
    const discount = Math.max(0, discountKey ? cleanNumber(r[discountKey]) : 0);
    let unitPrice = priceKey ? cleanNumber(r[priceKey]) : 0;
    let totalPrice = totalKey ? cleanNumber(r[totalKey]) : 0;
    if (unitPrice <= 0 && totalPrice > 0 && quantity > 0) unitPrice = round((totalPrice + discount) / quantity);
    else if (totalPrice <= 0 && unitPrice > 0 && quantity > 0) totalPrice = Math.max(0, round(quantity * unitPrice - discount));
    const pay = paymentOf(cleanString(methodKey ? r[methodKey] : ""));
    const product = productName ? byName.get(norm(productName)) : undefined;
    const out: SaleRow = {
      row: i + 2,
      saleNumber: cleanString(numberKey ? r[numberKey] : "") || `IMP-${stamp}-${i + 1}`,
      dateIso: date.iso,
      dateLabel: date.label,
      productName,
      quantity,
      unitPrice,
      discount,
      totalPrice,
      customerName: cleanString(customerKey ? r[customerKey] : ""),
      customerPhone: cleanString(phoneKey ? r[phoneKey] : ""),
      paymentMethod: pay.method,
      amountPaid: paidKey && hasNumber(r[paidKey]) ? Math.max(0, cleanNumber(r[paidKey])) : null,
      creditHint: pay.credit,
      notes: cleanString(notesKey ? r[notesKey] : ""),
      status: "valid",
      product,
    };
    if (!productName) Object.assign(out, { status: "error", message: "Missing product or item name" });
    else if (quantity <= 0) Object.assign(out, { status: "error", message: "Quantity must be greater than 0" });
    else if (totalPrice <= 0 && unitPrice <= 0) Object.assign(out, { status: "error", message: "Unit price or total amount must be greater than 0" });
    else if (!date.ok && rawDate) Object.assign(out, { status: "warning", message: "Date not recognised, so today was used" });
    else if (!product) Object.assign(out, { status: autoCreate ? "warning" : "error", message: autoCreate ? "New product will be added to your products" : "Product not in your products" });
    return out;
  });
}

export interface ImportedReceipt {
  saleNumber: string;
  createdAt: string;
  dateLabel: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  notes: string;
  items: SaleRow[];
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  amountOwed: number;
  paymentStatus: PaymentStatus;
}

/** Lines with the same sale number and day become one receipt, with the phone's payment rules. */
export function groupReceipts(rows: SaleRow[]): ImportedReceipt[] {
  const groups = new Map<string, SaleRow[]>();
  for (const r of rows) {
    if (r.status === "error") continue;
    const key = `${r.saleNumber}::${r.dateLabel}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((items) => {
    const first = items[0];
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const discountAmount = items.reduce((s, i) => s + i.discount, 0);
    const totalAmount = items.reduce((s, i) => s + i.totalPrice, 0);
    let amountPaid = totalAmount;
    const paid = items.map((i) => i.amountPaid).filter((v): v is number => v !== null);
    if (paid.length > 0) {
      // Every line repeating one receipt-level amount counts once.
      const same = paid.every((v) => v === paid[0]);
      amountPaid = items.length > 1 && same && paid[0] > items[0].totalPrice ? Math.min(totalAmount, paid[0]) : Math.min(totalAmount, paid.reduce((s, v) => s + v, 0));
    } else if (first.creditHint) amountPaid = 0;
    const amountOwed = Math.max(0, round(totalAmount - amountPaid));
    return {
      saleNumber: first.saleNumber,
      createdAt: first.dateIso,
      dateLabel: first.dateLabel,
      customerName: first.customerName || (amountOwed > 0 ? "Credit Customer" : ""),
      customerPhone: first.customerPhone,
      paymentMethod: first.paymentMethod,
      notes: first.notes ? `Excel Import · ${first.notes}` : "Imported from Excel",
      items,
      subtotal: round(subtotal),
      discountAmount: round(discountAmount),
      totalAmount: round(totalAmount),
      amountPaid: round(amountPaid),
      amountOwed,
      paymentStatus: amountOwed <= 0 ? "paid" : amountPaid > 0 ? "partial" : "credit",
    };
  });
}

/** One batch per receipt; a product missing from your list is added the first time it appears. */
export function buildSalesImport(input: {
  businessId: string;
  branchId: string;
  userId: string;
  receipts: ImportedReceipt[];
  products: Product[];
  customers: Customer[];
  deductStock: boolean;
  autoCreate: boolean;
}): { batches: Batch[]; items: number; newProducts: number } {
  const known = new Map(input.products.map((p) => [norm(p.name), p]));
  const batches: Batch[] = [];
  let items = 0;
  let newProducts = 0;
  for (const receipt of input.receipts) {
    const productSteps: Step[] = [];
    const cart: CartItem[] = [];
    for (const line of receipt.items) {
      let product = known.get(norm(line.productName));
      if (!product) {
        if (!input.autoCreate) continue;
        const timestamp = nowIso();
        product = {
          id: newId(),
          business_id: input.businessId,
          name: line.productName,
          unit: "piece",
          cost_price: 0,
          selling_price: line.unitPrice > 0 ? line.unitPrice : round(line.totalPrice / Math.max(1, line.quantity)),
          reorder_level: 5,
          is_service: false,
          is_active: true,
          created_at: timestamp,
          updated_at: timestamp,
          inventory: [],
        } as Product;
        known.set(norm(line.productName), product);
        newProducts += 1;
        const { inventory: _inv, ...row } = product;
        void _inv;
        productSteps.push({ op: "insert", table: "products", row: row as unknown as Record<string, unknown> });
        productSteps.push({ op: "stock", product_id: product.id, branch_id: input.branchId, delta: 0 });
      }
      cart.push({
        product,
        quantity: line.quantity,
        stock_quantity: line.quantity,
        sale_unit: product.unit || "piece",
        bundle_size: 1,
        unit_price: line.unitPrice,
        discount_amount: line.discount,
        total_price: line.totalPrice,
      } as CartItem);
    }
    if (cart.length === 0) continue;
    const sale = buildSale({
      businessId: input.businessId,
      branchId: input.branchId,
      userId: input.userId,
      cart,
      customerName: receipt.customerName,
      customerPhone: receipt.customerPhone,
      customers: input.customers,
      paymentMethod: receipt.paymentMethod,
      notes: receipt.notes,
      subtotal: receipt.subtotal,
      discountAmount: receipt.discountAmount,
      totalAmount: receipt.totalAmount,
      amountPaid: receipt.amountPaid,
      amountOwed: receipt.amountOwed,
      paymentStatus: receipt.paymentStatus,
      saleNumber: receipt.saleNumber,
      createdAt: receipt.createdAt,
      deductStock: input.deductStock,
    });
    items += cart.length;
    batches.push({ ...sale, kind: "sale", steps: [...productSteps, ...sale.steps], summary: `Sale ${receipt.saleNumber} imported` });
  }
  return { batches, items, newProducts };
}
