"use client";

// Saves, ported from the phone app's lib/offlineRecords.ts, lib/services/
// records.ts and lib/stockPurchaseLink.ts. Each builder produces exactly the
// rows the phone writes (same ids, numbers, note tags, stock movements and
// purchase links); they are sent as one batch to web_apply_batch, which
// applies them atomically and only once. Stock and debt balances change by
// adding or subtracting on the server, so saves from several devices all count.
import { calculateWeightedAverageCost } from "@/lib/shared/costing";
import { findCustomerByName, tidyCustomerName } from "@/lib/shared/customerNames";
import { createAltUnitNote, formatBankPaymentNote, formatMixedPaymentNote, getSaleUnitOption } from "@/lib/shared/records";
import type { CartItem, Customer, CustomerDebt, CustomerRequest, DailySummary, Expense, PaymentAccount, PaymentMethod, PaymentStatus, Product, RevenueActivity, Supplier } from "@/lib/shared/types";
import { getAppSettings } from "@/lib/client/appSettings";
import { saveRecord } from "./outbox";
import type { PurchaseRecord } from "./purchases";
import { localDateString } from "./queries";

export type Step = Record<string, unknown> & { op: string };
export interface Batch {
  id: string;
  kind: string;
  steps: Step[];
  /** What to tell the person once it's saved. */
  summary: string;
  createdAt: string;
  /** How the record shows on screens while it waits on this device to sync. */
  meta?: BatchMeta;
}

export interface BatchMeta {
  activity?: RevenueActivity;
  /** A sale's profit, by the phone's rule (total minus cost, never below 0). */
  profit?: number;
  newDebt?: CustomerDebt;
  payment?: { debtId: string; amount: number };
  expense?: Expense;
  /** A record on the server this one changes or removes: hidden from lists while waiting. */
  replaces?: { kind: "sale" | "debt_repayment" | "purchase" | "expense" | "request"; id: string };
  /** Best guess at stock changes the server will make (edits and deletions work them out there). */
  stockDeltas?: { product_id: string; branch_id: string; delta: number }[];
  /** Changes to today's figures, when they can't be read off `activity` (edits and deletions). */
  dash?: { sales: number; count: number; owed: number };
  /** An edit or deletion's effect on the sale's debt. */
  saleDebt?: { saleId: string; remove?: boolean; balance?: number; original?: number };
  /** A debt forgiven or deleted: off the open debts list while it waits. */
  debtGone?: { debtId: string };
  /** A deleted payment's amount going back onto its debt. */
  debtRestore?: { debtId: string; amount: number; saleId?: string };
  /** A customer or supplier added, changed or removed (lists show it while it waits). */
  person?: { kind: "customer" | "supplier"; row: Record<string, unknown>; removed?: boolean };
  /** Goods bought, recorded, changed or deleted. */
  purchase?: { row: PurchaseRecord; removed?: boolean };
  /** A bank account or POS terminal added or removed. */
  account?: { row: PaymentAccount; removed?: boolean };
  /** A market list request added, ticked or removed. */
  request?: { row: CustomerRequest; removed?: boolean };
  /** A day closed (with its saved figures) or reopened. */
  day?: { branchId: string; date: string; summary?: DailySummary; reopened?: boolean };
}

const stepRow = (steps: Step[], table: string) =>
  (steps.find((x) => x.op === "insert" && x.table === table)?.row ?? undefined) as Record<string, unknown> | undefined;

const round = (n: number) => Number(Number(n).toFixed(2));
export const newId = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const saleNumber = () => `OFF-${Date.now().toString(36).toUpperCase()}`;
const purchaseNumber = () =>
  `OFF-PUR-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

/**
 * Saves a batch through the device outbox: "synced" when the server has it,
 * "queued" when it's kept on this device and will sync automatically.
 */
export function submitBatch(batch: Batch, ctx: { userId: string; businessId: string; branchId: string }) {
  return saveRecord(batch, ctx);
}

/** The customer step: the business's existing customer with this name, else a new one. */
function customerFor(businessId: string, name: string, phone: string, customers: Customer[], timestamp: string) {
  const tidy = tidyCustomerName(name);
  if (!tidy) return { id: undefined as string | undefined, name: "", step: null as Step | null };
  const existing = findCustomerByName(customers, tidy);
  if (existing) return { id: existing.id, name: existing.name, step: null };
  const id = newId();
  return {
    id,
    name: tidy,
    step: {
      op: "customer",
      row: { id, business_id: businessId, name: tidy, phone: phone.trim() || null, is_active: true, created_at: timestamp, updated_at: timestamp },
    } as Step,
  };
}

// ─── Sale ───────────────────────────────────────────────────────────────────

export interface SaleInput {
  businessId: string;
  branchId: string;
  userId: string;
  cart: CartItem[];
  customerName: string;
  customerPhone: string;
  customers: Customer[];
  paymentMethod: PaymentMethod;
  cashAmount?: number;
  transferAmount?: number;
  /** The bank account or POS terminal paid into (transfer, POS, or a split's transfer). */
  paymentAccountId?: string;
  bankName?: string;
  notes?: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  amountOwed: number;
  paymentStatus: PaymentStatus;
  dueDate?: string;
  /** Imports: the sale number from the spreadsheet. */
  saleNumber?: string;
  /** Imports: when the sale happened. */
  createdAt?: string;
  /** Imports: false to leave stock as it is (the phone's "Deduct stock" switch). */
  deductStock?: boolean;
}

export function buildSale(input: SaleInput): Batch & { saleNumber: string } {
  const timestamp = nowIso();
  const saleId = newId();
  const number = input.saleNumber?.trim() || saleNumber();
  // When it happened: now, or the date from an imported spreadsheet.
  const when = input.createdAt ?? timestamp;
  const customer = customerFor(input.businessId, input.customerName, input.customerPhone, input.customers, timestamp);
  const steps: Step[] = [];
  if (customer.step) steps.push(customer.step);

  let notes: string | null =
    input.paymentMethod === "mixed" && input.cashAmount !== undefined && input.transferAmount !== undefined
      ? formatMixedPaymentNote(input.cashAmount, input.transferAmount, input.notes)
      : input.notes || null;
  if (input.bankName?.trim()) notes = formatBankPaymentNote(input.bankName, input.paymentAccountId, notes ?? undefined) || null;

  steps.push({
    op: "insert",
    table: "sales",
    row: {
      id: saleId,
      business_id: input.businessId,
      branch_id: input.branchId,
      customer_id: customer.id ?? null,
      sale_number: number,
      subtotal: round(input.subtotal),
      discount_amount: round(input.discountAmount),
      tax_amount: 0,
      total_amount: round(input.totalAmount),
      amount_paid: round(input.amountPaid),
      amount_owed: round(input.amountOwed),
      payment_status: input.paymentStatus,
      payment_method: input.paymentMethod,
      cash_amount: input.cashAmount != null ? round(input.cashAmount) : null,
      transfer_amount: input.transferAmount != null ? round(input.transferAmount) : null,
      payment_account_id: input.paymentAccountId || null,
      bank_name: input.bankName?.trim() || null,
      notes,
      sold_by: input.userId,
      created_at: when,
      updated_at: timestamp,
    },
  });

  for (const item of input.cart) {
    const factor = getSaleUnitOption(item.product, item.sale_unit, item.bundle_size).stockFactor;
    steps.push({
      op: "insert",
      table: "sale_items",
      row: {
        id: newId(),
        sale_id: saleId,
        product_id: item.product.id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        cost_price: round(Number(item.product.cost_price ?? 0) * factor),
        discount_amount: item.discount_amount,
        total_price: item.total_price,
        created_at: when,
      },
    });
    if (!item.product.is_service && input.deductStock !== false) {
      steps.push({ op: "stock", product_id: item.product.id, branch_id: input.branchId, delta: -item.stock_quantity });
      steps.push({
        op: "insert",
        table: "stock_movements",
        row: {
          id: newId(),
          business_id: input.businessId,
          branch_id: input.branchId,
          product_id: item.product.id,
          type: "stock_out",
          quantity: item.quantity,
          reference: number,
          notes: item.sale_unit !== item.product.unit ? createAltUnitNote(item.sale_unit) : null,
          performed_by: input.userId,
          created_at: when,
        },
      });
    }
  }

  if (input.amountOwed > 0 && customer.name) {
    steps.push({
      op: "insert",
      table: "customer_debts",
      row: {
        id: newId(),
        business_id: input.businessId,
        branch_id: input.branchId,
        customer_id: customer.id ?? null,
        sale_id: saleId,
        customer_name: customer.name,
        customer_phone: input.customerPhone.trim() || null,
        original_amount: round(input.totalAmount),
        amount_paid: round(input.amountPaid),
        balance: round(input.amountOwed),
        due_date: input.dueDate || null,
        status: input.paymentStatus === "partial" ? "partial" : "outstanding",
        notes: input.notes || null,
        created_at: when,
        updated_at: timestamp,
      },
    });
  }

  const saleCost = input.cart.reduce(
    (sum, i) => sum + Number(i.product.cost_price ?? 0) * getSaleUnitOption(i.product, i.sale_unit, i.bundle_size).stockFactor * i.quantity,
    0,
  );
  const items = input.cart.map((i) => ({
    product_id: i.product.id,
    quantity: i.quantity,
    unit_price: i.unit_price,
    total_price: i.total_price,
    product_name: i.product.name,
  }));
  const activity: RevenueActivity = {
    id: saleId,
    kind: "sale",
    customer_name: customer.name || "Walk-in Customer",
    customer_phone: input.customerPhone.trim() || undefined,
    reference: number,
    total_amount: round(input.totalAmount),
    amount_paid: round(input.amountPaid),
    amount_owed: round(input.amountOwed),
    payment_status: input.paymentStatus,
    payment_method: input.paymentMethod,
    subtotal: round(input.subtotal),
    discount_amount: round(input.discountAmount),
    notes: notes ?? undefined,
    items_summary: items.map((i) => `${i.quantity}x ${i.product_name}`).join(", "),
    created_at: when,
    sale_id: saleId,
    items,
  };
  return {
    id: newId(),
    kind: "sale",
    steps,
    summary: `Sale ${number} saved`,
    createdAt: timestamp,
    saleNumber: number,
    meta: {
      activity,
      profit: round(Math.max(0, input.totalAmount - saleCost)),
      newDebt: stepRow(steps, "customer_debts") as unknown as CustomerDebt | undefined,
    },
  };
}

// ─── Expense ────────────────────────────────────────────────────────────────

export function buildExpense(input: {
  businessId: string;
  branchId: string;
  userId: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  expenseDate: string;
}): Batch {
  const timestamp = nowIso();
  const batch: Batch = {
    id: newId(),
    kind: "expense",
    createdAt: timestamp,
    summary: "Expense saved",
    steps: [
      {
        op: "insert",
        table: "expenses",
        row: {
          id: newId(),
          business_id: input.businessId,
          branch_id: input.branchId,
          category: input.category,
          description: input.description,
          amount: round(input.amount),
          payment_method: input.paymentMethod,
          expense_date: input.expenseDate,
          recorded_by: input.userId,
          created_at: timestamp,
          updated_at: timestamp,
        },
      },
    ],
  };
  batch.meta = { expense: stepRow(batch.steps, "expenses") as unknown as Expense };
  return batch;
}

// ─── Debts ──────────────────────────────────────────────────────────────────

/** A debt not tied to a sale ("Record debt" on the phone). */
export function buildDebt(input: {
  businessId: string;
  branchId: string;
  customerName: string;
  customerPhone: string;
  customers: Customer[];
  amount: number;
  dueDate?: string;
  notes?: string;
}): Batch {
  const timestamp = nowIso();
  const customer = customerFor(input.businessId, input.customerName, input.customerPhone, input.customers, timestamp);
  const steps: Step[] = [];
  if (customer.step) steps.push(customer.step);
  steps.push({
    op: "insert",
    table: "customer_debts",
    row: {
      id: newId(),
      business_id: input.businessId,
      branch_id: input.branchId,
      customer_id: customer.id ?? null,
      customer_name: customer.name,
      customer_phone: input.customerPhone.trim() || null,
      original_amount: round(input.amount),
      amount_paid: 0,
      balance: round(input.amount),
      due_date: input.dueDate || null,
      status: "outstanding",
      notes: input.notes || null,
      created_at: timestamp,
      updated_at: timestamp,
    },
  });
  return {
    id: newId(),
    kind: "debt",
    steps,
    summary: `Debt for ${customer.name} saved`,
    createdAt: timestamp,
    meta: { newDebt: stepRow(steps, "customer_debts") as unknown as CustomerDebt },
  };
}

/** A payment towards a debt. The balance is reduced on the server. */
export function buildRepayment(input: {
  userId: string;
  debt: CustomerDebt;
  amount: number;
  paymentMethod: PaymentMethod;
  cashAmount?: number;
  transferAmount?: number;
  /** The bank account or POS terminal it was paid into (transfer and POS). */
  paymentAccountId?: string;
  bankName?: string;
  notes?: string;
}): Batch {
  const timestamp = nowIso();
  const amount = round(input.amount);
  let notes: string | null =
    input.paymentMethod === "mixed" && input.cashAmount !== undefined && input.transferAmount !== undefined
      ? formatMixedPaymentNote(input.cashAmount, input.transferAmount, input.notes)
      : input.notes || null;
  if (input.bankName?.trim()) notes = formatBankPaymentNote(input.bankName, input.paymentAccountId, notes ?? undefined) || null;
  return {
    id: newId(),
    kind: "repayment",
    createdAt: timestamp,
    summary: `Payment from ${input.debt.customer_name} saved`,
    meta: {
      payment: { debtId: input.debt.id, amount },
      activity: {
        id: `pay-${input.debt.id}-${timestamp}`,
        kind: "debt_repayment",
        customer_name: input.debt.customer_name,
        customer_phone: input.debt.customer_phone,
        reference: input.debt.sale_id ? "Debt Settlement" : "Debt Collection",
        total_amount: amount,
        amount_paid: amount,
        amount_owed: round(Math.max(0, Number(input.debt.balance) - amount)),
        payment_status: Number(input.debt.balance) - amount <= 0 ? "paid" : "partial",
        payment_method: input.paymentMethod,
        notes: notes ?? undefined,
        created_at: timestamp,
        sale_id: input.debt.sale_id,
        debt_id: input.debt.id,
      },
    },
    steps: [
      {
        op: "insert",
        table: "debt_repayments",
        row: {
          id: newId(),
          debt_id: input.debt.id,
          amount,
          payment_method: input.paymentMethod,
          cash_amount: input.cashAmount != null ? round(input.cashAmount) : null,
          transfer_amount: input.transferAmount != null ? round(input.transferAmount) : null,
          payment_account_id: input.paymentAccountId || null,
          bank_name: input.bankName?.trim() || null,
          notes,
          recorded_by: input.userId,
          created_at: timestamp,
        },
      },
      { op: "debt_payment", debt_id: input.debt.id, amount },
    ],
  };
}

// ─── Stock ──────────────────────────────────────────────────────────────────

export interface PurchaseChoice {
  record: boolean;
  supplierName: string;
  /** A supplier already in the list (a voice restock names one). */
  supplierId?: string;
  paidInFull: boolean;
  /** Paid now when only part was paid (a voice restock); paidInFull decides otherwise. */
  amountPaid?: number;
}

/** The purchase behind a stock addition (owners and managers), as the phone records it. */
export function purchaseSteps(params: {
  businessId: string;
  branchId: string;
  userId: string;
  product: Pick<Product, "id">;
  quantity: number;
  unitCost: number;
  choice: PurchaseChoice;
  suppliers: Supplier[];
  notes: string;
  timestamp: string;
  /** Staff can't record purchases themselves: the server records one at the saved cost price. */
  staff?: boolean;
  /** The day the goods came in (said by voice); today when not given. */
  purchaseDate?: string;
}): { steps: Step[]; link: { purchase_id: string; reference: string } | null } {
  if (!params.choice.record || params.quantity <= 0) return { steps: [], link: null };
  // "Keep stock and purchases in step" is off on this device.
  if (!getAppSettings().inventoryPurchaseSyncEnabled) return { steps: [], link: null };
  const purchaseId = newId();
  const number = purchaseNumber();
  if (params.staff) {
    return {
      steps: [
        {
          op: "staff_restock_purchase",
          args: {
            p_purchase_id: purchaseId,
            p_business_id: params.businessId,
            p_branch_id: params.branchId,
            p_purchase_number: number,
            p_items: [{ id: newId(), product_id: params.product.id, quantity: round(params.quantity) }],
            p_purchase_date: params.purchaseDate ?? localDateString(),
            p_notes: params.notes,
          },
        },
      ],
      link: { purchase_id: purchaseId, reference: number },
    };
  }
  const total = round(params.quantity * params.unitCost);
  const paid = params.choice.paidInFull ? total : round(Math.min(Math.max(params.choice.amountPaid ?? 0, 0), total));
  const owed = round(Math.max(0, total - paid));
  const status: PaymentStatus = paid >= total ? "paid" : paid > 0 ? "partial" : "credit";
  const steps: Step[] = [];

  const supplierName = params.choice.supplierName.replace(/\s+/g, " ").trim();
  let supplierId: string | null = null;
  if (supplierName) {
    const key = supplierName.toLowerCase();
    const existing =
      params.suppliers.find((s) => params.choice.supplierId && s.id === params.choice.supplierId) ??
      params.suppliers.find((s) => s.name.replace(/\s+/g, " ").trim().toLowerCase() === key);
    supplierId = existing?.id ?? newId();
    if (!existing) {
      steps.push({
        op: "supplier",
        row: { id: supplierId, business_id: params.businessId, name: supplierName, is_active: true, created_at: params.timestamp, updated_at: params.timestamp },
      });
    }
  }
  steps.push({
    op: "insert",
    table: "purchases",
    row: {
      id: purchaseId,
      business_id: params.businessId,
      branch_id: params.branchId,
      supplier_id: supplierId,
      purchase_number: number,
      total_amount: total,
      discount_amount: 0,
      amount_paid: paid,
      amount_owed: owed,
      payment_status: status,
      notes: params.notes,
      purchase_date: params.purchaseDate ?? localDateString(),
      recorded_by: params.userId,
      created_at: params.timestamp,
      updated_at: params.timestamp,
    },
  });
  steps.push({
    op: "insert",
    table: "purchase_items",
    row: {
      id: newId(),
      purchase_id: purchaseId,
      product_id: params.product.id,
      quantity: round(params.quantity),
      unit_cost: round(params.unitCost),
      total_cost: total,
      created_at: params.timestamp,
    },
  });
  if (owed > 0) {
    steps.push({
      op: "insert",
      table: "supplier_debts",
      row: {
        id: newId(),
        business_id: params.businessId,
        supplier_id: supplierId,
        purchase_id: purchaseId,
        supplier_name: supplierName,
        original_amount: total,
        amount_paid: paid,
        balance: owed,
        status: status === "partial" ? "partial" : "outstanding",
        notes: params.notes,
        created_at: params.timestamp,
        updated_at: params.timestamp,
      },
    });
  }
  return { steps, link: { purchase_id: purchaseId, reference: number } };
}

/** A purchase you owe needs a supplier, as on the phone. */
export const purchaseProblem = (choice: PurchaseChoice) =>
  choice.record && !choice.paidInFull && !choice.supplierName.trim()
    ? "Add the supplier you owe, or mark the goods as paid in full."
    : null;

export function buildNewProduct(input: {
  businessId: string;
  branchId: string;
  userId: string;
  product: {
    name: string;
    unit: string;
    cost_price: number;
    selling_price: number;
    reorder_level: number;
    is_service: boolean;
    category_id?: string | null;
    sku?: string | null;
    barcode?: string | null;
  };
  openingQuantity: number;
  purchase: PurchaseChoice;
  suppliers: Supplier[];
  /** A cashier or auditor: the opening stock's purchase is recorded by the server. */
  staff?: boolean;
  /** The stock history note for the opening stock (default "Opening stock"). */
  openingNote?: string;
  /** The day the goods came in (said by voice). */
  purchaseDate?: string;
}): Batch {
  const timestamp = nowIso();
  const productId = newId();
  const qty = input.product.is_service ? 0 : round(input.openingQuantity);
  const cost = round(input.product.cost_price);
  const steps: Step[] = [
    {
      op: "insert",
      table: "products",
      row: {
        id: productId,
        business_id: input.businessId,
        category_id: input.product.category_id ?? null,
        name: input.product.name.trim(),
        sku: input.product.sku || null,
        barcode: input.product.barcode || null,
        unit: input.product.unit,
        cost_price: cost,
        selling_price: round(input.product.selling_price),
        reorder_level: Number(input.product.reorder_level ?? 5),
        is_service: input.product.is_service,
        is_active: true,
        created_at: timestamp,
        updated_at: timestamp,
      },
    },
  ];
  const purchase = purchaseSteps({
    businessId: input.businessId,
    branchId: input.branchId,
    userId: input.userId,
    product: { id: productId },
    quantity: qty,
    unitCost: cost,
    choice: input.purchase,
    suppliers: input.suppliers,
    notes: `Opening stock for ${input.product.name.trim()}`,
    purchaseDate: input.purchaseDate,
    timestamp,
    staff: input.staff,
  });
  steps.push(...purchase.steps);
  // A stock row for this branch even at zero, as the phone's snapshot does.
  steps.push({ op: "stock", product_id: productId, branch_id: input.branchId, delta: qty });
  if (qty > 0) {
    steps.push({
      op: "insert",
      table: "stock_movements",
      row: {
        id: newId(),
        business_id: input.businessId,
        branch_id: input.branchId,
        product_id: productId,
        type: "stock_in",
        quantity: qty,
        unit_cost: cost || null,
        total_cost: cost ? round(cost * qty) : null,
        notes: input.openingNote ?? "Opening stock",
        performed_by: input.userId,
        created_at: timestamp,
        ...(purchase.link ?? {}),
      },
    });
  }
  return { id: newId(), kind: "product", steps, summary: `${input.product.name.trim()} added`, createdAt: timestamp };
}

export type CostStrategy = "weighted" | "new" | "old";

/** Same rule as the phone's stock screen. */
export function costAfterRestock(p: { currentStock: number; currentCost: number; addedQuantity: number; newUnitCost: number; strategy: CostStrategy }) {
  if (p.strategy === "old") return p.currentCost;
  if (p.strategy === "new") return p.newUnitCost;
  return round(
    calculateWeightedAverageCost({
      currentStock: p.currentStock,
      currentCostPrice: p.currentCost,
      addedQuantity: p.addedQuantity,
      newUnitCost: p.newUnitCost,
    }),
  );
}

export function buildRestock(input: {
  businessId: string;
  branchId: string;
  userId: string;
  product: Product;
  currentStock: number;
  quantity: number;
  unitCost: number;
  costStrategy: CostStrategy;
  sellingPrice?: number;
  purchase: PurchaseChoice;
  suppliers: Supplier[];
  /** The day the goods came in (said by voice). */
  purchaseDate?: string;
  /** The stock history note (default "Restocked from inventory."). */
  notes?: string;
}): Batch {
  const timestamp = nowIso();
  const qty = round(input.quantity);
  const currentCost = Number(input.product.cost_price ?? 0);
  const nextCost = costAfterRestock({
    currentStock: input.currentStock,
    currentCost,
    addedQuantity: qty,
    newUnitCost: input.unitCost,
    strategy: input.costStrategy,
  });
  const purchase = purchaseSteps({
    businessId: input.businessId,
    branchId: input.branchId,
    userId: input.userId,
    product: input.product,
    quantity: qty,
    unitCost: input.unitCost,
    choice: input.purchase,
    suppliers: input.suppliers,
    notes: `Restock of ${input.product.name}`,
    purchaseDate: input.purchaseDate,
    timestamp,
  });
  const note = input.notes ?? "Restocked from inventory.";
  const steps: Step[] = [
    ...purchase.steps,
    { op: "product_prices", id: input.product.id, cost_price: nextCost, selling_price: input.sellingPrice ?? input.product.selling_price },
    { op: "stock", product_id: input.product.id, branch_id: input.branchId, delta: qty },
    {
      op: "insert",
      table: "stock_movements",
      row: {
        id: newId(),
        business_id: input.businessId,
        branch_id: input.branchId,
        product_id: input.product.id,
        type: "stock_in",
        quantity: qty,
        unit_cost: input.unitCost > 0 ? input.unitCost : null,
        total_cost: input.unitCost > 0 ? round(input.unitCost * qty) : null,
        notes: purchase.link ? `${note} Purchase ${purchase.link.reference}.` : note,
        performed_by: input.userId,
        created_at: timestamp,
        ...(purchase.link ?? {}),
      },
    },
  ];
  // The phone also moves the cost on this product's past sale lines when it changes.
  if (Number(nextCost) !== currentCost) steps.push({ op: "sale_items_cost", product_id: input.product.id, cost_price: nextCost });
  return { id: newId(), kind: "restock", steps, summary: `${qty} added to ${input.product.name}`, createdAt: timestamp };
}

// ─── Edit and delete (as the phone's Sales screen) ──────────────────────────

const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

export interface SaleEditInput extends Omit<SaleInput, "dueDate" | "paymentStatus"> {
  /** The sale as it is now (from the server, or the copy on screen offline). */
  original: RevenueActivity;
  /** Debt payments made on the sale since; they still count towards it. */
  paidSince: number;
}

/**
 * Changes a sale. The server puts back the stock the sale took, takes what it
 * takes now, rewrites its items (with costs from the products) and settles its
 * debt, all from what it holds when the change arrives, so an edit made
 * offline is still right.
 */
export function buildSaleEdit(input: SaleEditInput): Batch {
  const timestamp = nowIso();
  const o = input.original;
  const saleId = o.sale_id ?? o.id;
  const customer = customerFor(input.businessId, input.customerName, input.customerPhone, input.customers, timestamp);
  const steps: Step[] = [];
  if (customer.step) steps.push(customer.step);
  let notes: string | null =
    input.paymentMethod === "mixed" && input.cashAmount !== undefined && input.transferAmount !== undefined
      ? formatMixedPaymentNote(input.cashAmount, input.transferAmount, input.notes)
      : input.notes || null;
  // The account paid into: the one chosen now, else the sale's own (as the phone keeps it).
  const bank = input.bankName?.trim() || input.original.bank_name || "";
  if (bank) notes = formatBankPaymentNote(bank, input.paymentAccountId ?? input.original.payment_account_id, notes ?? undefined) || null;
  const owed = round(Math.max(0, input.totalAmount - input.amountPaid - input.paidSince));
  steps.push({
    op: "sale_edit",
    sale_id: saleId,
    debt_id: newId(),
    row: {
      customer_id: customer.id ?? null,
      customer_name: customer.name || null,
      customer_phone: input.customerPhone.trim() || null,
      subtotal: round(input.subtotal),
      discount_amount: round(input.discountAmount),
      total_amount: round(input.totalAmount),
      amount_paid: round(input.amountPaid),
      payment_method: input.paymentMethod,
      cash_amount: input.cashAmount != null ? round(input.cashAmount) : null,
      transfer_amount: input.transferAmount != null ? round(input.transferAmount) : null,
      payment_account_id: input.paymentAccountId || null,
      bank_name: input.bankName?.trim() || null,
      notes,
      debt_notes: input.notes || null,
    },
    items: input.cart.map((item) => ({
      id: newId(),
      product_id: item.product.id,
      quantity: item.quantity,
      stock_quantity: item.stock_quantity,
      unit_price: item.unit_price,
      discount_amount: item.discount_amount,
      total_price: item.total_price,
    })),
  });

  // What screens show until the server answers.
  const before = new Map<string, number>();
  for (const i of o.items ?? []) if (i.product_id) before.set(i.product_id, (before.get(i.product_id) ?? 0) + Number(i.quantity));
  const after = new Map<string, number>();
  for (const i of input.cart) if (!i.product.is_service) after.set(i.product.id, (after.get(i.product.id) ?? 0) + i.stock_quantity);
  const services = new Set(input.cart.filter((i) => i.product.is_service).map((i) => i.product.id));
  const stockDeltas = [...new Set([...before.keys(), ...after.keys()])]
    .filter((id) => !services.has(id))
    .map((id) => ({ product_id: id, branch_id: input.branchId, delta: round((before.get(id) ?? 0) - (after.get(id) ?? 0)) }))
    .filter((d) => d.delta !== 0);
  const items = input.cart.map((i) => ({
    product_id: i.product.id,
    quantity: i.quantity,
    unit_price: i.unit_price,
    total_price: i.total_price,
    product_name: i.product.name,
  }));
  const status: PaymentStatus = owed <= 0 ? "paid" : input.amountPaid + input.paidSince > 0 ? "partial" : "credit";
  const activity: RevenueActivity = {
    ...o,
    customer_name: customer.name || "Walk-in Customer",
    customer_phone: input.customerPhone.trim() || undefined,
    total_amount: round(input.totalAmount),
    amount_paid: round(input.amountPaid),
    amount_owed: owed,
    payment_status: status,
    payment_method: input.paymentMethod,
    subtotal: round(input.subtotal),
    discount_amount: round(input.discountAmount),
    notes: notes ?? undefined,
    items_summary: items.map((i) => `${i.quantity}x ${i.product_name}`).join(", "),
    items,
  };
  const today = sameDay(o.created_at);
  return {
    id: newId(),
    kind: "sale_edit",
    steps,
    summary: `Changes to sale ${o.reference} saved`,
    createdAt: timestamp,
    meta: {
      activity,
      replaces: { kind: "sale", id: saleId },
      stockDeltas,
      dash: {
        sales: today ? round(input.amountPaid - Number(o.amount_paid ?? 0)) : 0,
        count: 0,
        owed: round(owed - Number(o.amount_owed ?? 0)),
      },
      saleDebt: owed > 0 || input.paidSince > 0 ? { saleId, balance: owed, original: round(input.totalAmount) } : { saleId, remove: true },
    },
  };
}

/** Deletes a sale the phone app's way: stock goes back, its debt and that debt's payments go too. */
export function buildSaleDelete(a: RevenueActivity, branchId: string, products: Product[]): Batch {
  const saleId = a.sale_id ?? a.id;
  const services = new Set(products.filter((p) => p.is_service).map((p) => p.id));
  const back = new Map<string, number>();
  for (const i of a.items ?? []) if (i.product_id && !services.has(i.product_id)) back.set(i.product_id, (back.get(i.product_id) ?? 0) + Number(i.quantity));
  const today = sameDay(a.created_at);
  return {
    id: newId(),
    kind: "sale_delete",
    steps: [{ op: "sale_delete", sale_id: saleId }],
    summary: `Deletion of sale ${a.reference} saved`,
    createdAt: nowIso(),
    meta: {
      replaces: { kind: "sale", id: saleId },
      stockDeltas: [...back].map(([product_id, delta]) => ({ product_id, branch_id: branchId, delta })),
      dash: { sales: today ? -Number(a.amount_paid ?? 0) : 0, count: today ? -1 : 0, owed: -Number(a.amount_owed ?? 0) },
      saleDebt: { saleId, remove: true },
    },
  };
}

/** Deletes a debt payment; its amount goes back on the debt and the sale it came from. */
export function buildRepaymentDelete(a: RevenueActivity): Batch {
  const amount = Number(a.amount_paid ?? 0);
  const today = sameDay(a.created_at);
  return {
    id: newId(),
    kind: "repayment_delete",
    steps: [{ op: "repayment_delete", repayment_id: a.id }],
    summary: `Deletion of ${a.customer_name}'s payment saved`,
    createdAt: nowIso(),
    meta: {
      replaces: { kind: "debt_repayment", id: a.id },
      dash: { sales: today ? -amount : 0, count: today ? -1 : 0, owed: amount },
      debtRestore: a.debt_id ? { debtId: a.debt_id, amount, saleId: a.sale_id } : undefined,
    },
  };
}

// ─── Customers and suppliers (as the phone's customer and supplier forms) ──

export interface PersonInput {
  /** Set when changing an existing customer or supplier. */
  id?: string;
  businessId: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

function personRow(p: PersonInput, name: string) {
  const timestamp = nowIso();
  return {
    id: p.id ?? newId(),
    business_id: p.businessId,
    name,
    phone: p.phone.trim() || null,
    email: p.email.trim() || null,
    address: p.address.trim() || null,
    notes: p.notes.trim() || null,
    ...(p.id ? {} : { created_at: timestamp }),
    updated_at: timestamp,
  };
}

/** Adds or changes a customer. The server refuses a name another active customer already uses. */
export function buildCustomerSave(p: PersonInput): Batch & { personId: string } {
  const name = tidyCustomerName(p.name);
  if (!name) throw new Error("Add the customer's name.");
  const row = personRow(p, name);
  return {
    id: newId(),
    kind: "customer_save",
    steps: [{ op: "customer_save", row }],
    summary: `${name} ${p.id ? "updated" : "added"}`,
    createdAt: nowIso(),
    personId: row.id,
    meta: { person: { kind: "customer", row } },
  };
}

export function buildCustomerRemove(id: string, name: string): Batch {
  return {
    id: newId(),
    kind: "customer_remove",
    steps: [{ op: "customer_remove", id }],
    summary: `${name} removed`,
    createdAt: nowIso(),
    meta: { person: { kind: "customer", row: { id }, removed: true } },
  };
}

/** Adds or changes a supplier. The server refuses a name another active supplier already uses. */
export function buildSupplierSave(p: PersonInput): Batch & { personId: string } {
  const name = p.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Supplier name is required.");
  const row = personRow(p, name);
  return {
    id: newId(),
    kind: "supplier_save",
    steps: [{ op: "supplier_save", row }],
    summary: `${name} ${p.id ? "updated" : "added"}`,
    createdAt: nowIso(),
    personId: row.id,
    meta: { person: { kind: "supplier", row } },
  };
}

export function buildSupplierRemove(id: string, name: string): Batch {
  return {
    id: newId(),
    kind: "supplier_remove",
    steps: [{ op: "supplier_remove", id }],
    summary: `${name} removed`,
    createdAt: nowIso(),
    meta: { person: { kind: "supplier", row: { id }, removed: true } },
  };
}

// ─── Goods bought (as the phone's record-purchase screen) ──────────────────

export interface PurchaseLineInput {
  /** A product already in the catalogue. */
  product?: Pick<Product, "id" | "name" | "unit" | "is_service">;
  /** A product typed into the purchase: added to the catalogue with no stock. */
  newProduct?: { name: string; unit: string; selling_price: number };
  quantity: number;
  unitCost: number;
}

/** Same sums as the phone's calculatePurchaseTotals. */
export function purchaseTotals(lines: Pick<PurchaseLineInput, "quantity" | "unitCost">[], discount: number, paid: number) {
  const subtotal = round(lines.reduce((s, l) => s + round(l.quantity * l.unitCost), 0));
  const discountAmount = Math.max(0, round(discount));
  const totalAmount = Math.max(0, round(subtotal - discountAmount));
  const amountPaid = Math.max(0, Math.min(totalAmount, round(paid)));
  const amountOwed = Math.max(0, round(totalAmount - amountPaid));
  const paymentStatus: PaymentStatus = amountPaid >= totalAmount ? "paid" : amountPaid > 0 ? "partial" : "credit";
  return { subtotal, discountAmount, totalAmount, amountPaid, amountOwed, paymentStatus };
}

export interface PurchaseSaveInput {
  businessId: string;
  branchId: string;
  userId: string;
  /** The purchase being changed, if any. */
  existing?: PurchaseRecord;
  supplierName: string;
  suppliers: Supplier[];
  lines: PurchaseLineInput[];
  discount: number;
  amountPaid: number;
  notes: string;
  purchaseDate: string;
}

const supplierKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Records or changes goods bought. The server adds new products, moves stock
 * by the difference, updates costs and keeps the supplier debt in step, from
 * what it holds when the record arrives (web_save_purchase).
 */
export function buildPurchaseSave(input: PurchaseSaveInput): Batch & { purchaseId: string } {
  const timestamp = nowIso();
  const totals = purchaseTotals(input.lines, input.discount, input.amountPaid);
  if (input.lines.length === 0) throw new Error("Add at least one item before saving this purchase.");
  if (input.lines.some((l) => !(l.quantity > 0))) throw new Error("Each item needs a quantity above zero.");
  if (input.lines.some((l) => !(l.unitCost >= 0))) throw new Error("Each item needs a valid cost.");
  if (input.discount > totals.subtotal) throw new Error("Discount cannot be greater than the subtotal.");

  const steps: Step[] = [];
  const typed = input.supplierName.trim().replace(/\s+/g, " ");
  let supplierId: string | null = null;
  let supplierName: string | null = null;
  if (typed) {
    const known = input.suppliers.find((s) => !s.merged_into_id && supplierKey(s.name) === supplierKey(typed));
    supplierId = known?.id ?? newId();
    supplierName = known?.name ?? typed;
    // A new name is a new supplier (the server reuses one with the same name).
    if (!known) steps.push({ op: "supplier", row: { id: supplierId, business_id: input.businessId, name: typed, is_active: true, created_at: timestamp, updated_at: timestamp } });
  }
  if (!supplierId && totals.amountOwed > 0) throw new Error("Add the supplier you owe, or mark the purchase as paid in full.");

  const purchaseId = input.existing?.id ?? newId();
  // Numbered on the device, as the phone does (OFF-PUR-…), so numbers never repeat.
  const number = input.existing?.purchase_number ?? purchaseNumber();
  const items = input.lines.map((l) => ({
    id: newId(),
    product_id: l.product?.id ?? newId(),
    ...(l.newProduct ? { new_product: { name: l.newProduct.name.trim().replace(/\s+/g, " "), unit: l.newProduct.unit.trim() || "piece", selling_price: round(l.newProduct.selling_price) } } : {}),
    quantity: round(l.quantity),
    unit_cost: round(l.unitCost),
  }));
  const row = {
    id: purchaseId,
    business_id: input.businessId,
    branch_id: input.existing?.branch_id ?? input.branchId,
    supplier_id: supplierId,
    purchase_number: number,
    discount_amount: totals.discountAmount,
    amount_paid: totals.amountPaid,
    notes: input.notes.trim() || null,
    purchase_date: input.purchaseDate,
    created_at: input.existing?.created_at ?? timestamp,
  };
  steps.push({ op: "purchase_save", row, items });

  // How it shows while it waits, and the stock change to expect.
  const shown: PurchaseRecord = {
    id: purchaseId,
    business_id: input.businessId,
    branch_id: row.branch_id,
    supplier_id: supplierId ?? undefined,
    supplier_name: supplierName,
    purchase_number: number,
    total_amount: totals.totalAmount,
    discount_amount: totals.discountAmount,
    amount_paid: totals.amountPaid,
    amount_owed: totals.amountOwed,
    payment_status: totals.paymentStatus,
    notes: row.notes ?? undefined,
    purchase_date: input.purchaseDate,
    recorded_by: input.existing?.recorded_by ?? input.userId,
    created_at: row.created_at,
    updated_at: timestamp,
    items: input.lines.map((l, i) => ({
      id: items[i].id,
      product_id: items[i].product_id,
      quantity: items[i].quantity,
      unit_cost: items[i].unit_cost,
      total_cost: round(items[i].quantity * items[i].unit_cost),
      product_name: l.product?.name ?? l.newProduct?.name ?? "Item",
      unit: l.product?.unit ?? l.newProduct?.unit ?? "piece",
    })),
    pending: true,
  };
  // Stock moves by the difference per product (services hold no stock).
  const services = new Set(input.lines.filter((l) => l.product?.is_service).map((l) => l.product!.id));
  const delta = new Map<string, number>();
  const move = (id: string, by: number) => !services.has(id) && delta.set(id, round((delta.get(id) ?? 0) + by));
  for (const l of input.lines) if (l.product) move(l.product.id, l.quantity);
  for (const i of input.existing?.items ?? []) move(i.product_id, -i.quantity);

  const what = supplierName ? ` from ${supplierName}` : "";
  return {
    id: newId(),
    kind: input.existing ? "purchase_edit" : "purchase",
    steps,
    summary: input.existing ? `Goods record ${input.existing.purchase_number} updated` : `Goods recorded${what}`,
    createdAt: timestamp,
    purchaseId,
    meta: {
      purchase: { row: shown },
      ...(input.existing ? { replaces: { kind: "purchase" as const, id: purchaseId } } : {}),
      stockDeltas: [...delta].filter(([, d]) => d !== 0).map(([product_id, d]) => ({ product_id, branch_id: row.branch_id, delta: d })),
    },
  };
}

/** The phone's "Delete goods record": the purchase, its supplier debt and the stock it added go together. */
export function buildPurchaseDelete(p: PurchaseRecord, products: Pick<Product, "id" | "is_service">[]): Batch {
  const service = new Set(products.filter((x) => x.is_service).map((x) => x.id));
  return {
    id: newId(),
    kind: "purchase_delete",
    steps: [{ op: "purchase_delete", purchase_id: p.id }],
    summary: `Goods record ${p.purchase_number} deleted`,
    createdAt: nowIso(),
    meta: {
      purchase: { row: p, removed: true },
      replaces: { kind: "purchase", id: p.id },
      stockDeltas: p.items.filter((i) => !service.has(i.product_id)).map((i) => ({ product_id: i.product_id, branch_id: p.branch_id, delta: -i.quantity })),
    },
  };
}

// ─── Close and balance a day (as the phone's close-day screen) ─────────────

/** Saves the day's figures with the cash counted, and marks the day closed. Records stay editable, as on the phone. */
export function buildDayClose(input: { summary: DailySummary; actualCash: number; notes: string; userId: string }): Batch {
  const s = input.summary;
  const timestamp = nowIso();
  const actual = round(input.actualCash);
  const row = {
    id: s.id || newId(),
    business_id: s.business_id,
    branch_id: s.branch_id,
    summary_date: s.summary_date,
    total_sales: round(s.total_sales),
    total_expenses: round(s.total_expenses),
    total_purchases: round(s.total_purchases ?? 0),
    total_discounts: round(s.total_discounts ?? 0),
    gross_profit: round(s.gross_profit),
    net_profit: round(s.net_profit),
    cash_in_hand_expected: round(s.cash_in_hand_expected),
    cash_in_hand_actual: actual,
    discrepancy: round(actual - s.cash_in_hand_expected),
    notes: input.notes.trim(),
    created_at: s.created_at || timestamp,
  };
  return {
    id: newId(),
    kind: "day_close",
    steps: [{ op: "day_close", row }],
    summary: "Day closed",
    createdAt: timestamp,
    meta: { day: { branchId: s.branch_id, date: s.summary_date, summary: { ...s, ...row, closed_by: input.userId, is_closed: true, updated_at: timestamp } } },
  };
}

export function buildDayReopen(businessId: string, branchId: string, date: string): Batch {
  return {
    id: newId(),
    kind: "day_reopen",
    steps: [{ op: "day_reopen", business_id: businessId, branch_id: branchId, summary_date: date }],
    summary: "Day reopened",
    createdAt: nowIso(),
    meta: { day: { branchId, date, reopened: true } },
  };
}

// ─── Products and stock (as the phone's update-stock and record-damage) ────

export interface ProductPatch {
  name: string;
  unit: string;
  category_id: string | null;
  reorder_level: number;
  barcode: string | null;
  sku: string | null;
  is_service: boolean;
  /** Only sent by roles that may change prices. */
  selling_price?: number;
  cost_price?: number;
}

/**
 * Saves a product's details and, when the count changed, sets the stock to
 * the counted quantity. Stock going up can be recorded as a purchase, as on
 * the phone. The server works the stock change out from what it holds.
 */
export function buildProductUpdate(input: {
  businessId: string;
  branchId: string;
  userId: string;
  product: Product;
  patch: ProductPatch;
  currentStock: number;
  /** The counted quantity, when it changed. */
  countTo?: number;
  /** Restock: how many came in, added to what's there (the phone's Restock screen). */
  restockQuantity?: number;
  purchase?: PurchaseChoice;
  suppliers?: Supplier[];
  /** A cashier or auditor: purchases are recorded by the server. */
  staff?: boolean;
  /** The stock history note for a restock (default "Restocked from inventory."). */
  restockNote?: string;
}): Batch {
  const timestamp = nowIso();
  const name = input.patch.name.trim().replace(/\s+/g, " ");
  const steps: Step[] = [{ op: "product_update", row: { id: input.product.id, business_id: input.businessId, ...input.patch, name } }];
  const stockDeltas: BatchMeta["stockDeltas"] = [];

  if (input.restockQuantity !== undefined && input.restockQuantity > 0 && !input.patch.is_service) {
    const qty = round(input.restockQuantity);
    const unitCost = Number(input.patch.cost_price ?? input.product.cost_price ?? 0);
    const purchase = input.purchase
      ? purchaseSteps({
          businessId: input.businessId,
          branchId: input.branchId,
          userId: input.userId,
          product: input.product,
          quantity: qty,
          unitCost,
          choice: input.purchase,
          suppliers: input.suppliers ?? [],
          notes: `Restock of ${name}`,
          timestamp,
          staff: input.staff,
        })
      : { steps: [], link: null };
    const note = input.restockNote ?? "Restocked from inventory.";
    steps.push(...purchase.steps, { op: "stock", product_id: input.product.id, branch_id: input.branchId, delta: qty });
    steps.push({
      op: "insert",
      table: "stock_movements",
      row: {
        id: newId(),
        business_id: input.businessId,
        branch_id: input.branchId,
        product_id: input.product.id,
        type: "stock_in",
        quantity: qty,
        unit_cost: unitCost > 0 ? unitCost : null,
        total_cost: unitCost > 0 ? round(unitCost * qty) : null,
        notes: purchase.link ? `${note} Purchase ${purchase.link.reference}.` : note,
        performed_by: input.userId,
        created_at: timestamp,
        ...(purchase.link ?? {}),
      },
    });
    stockDeltas.push({ product_id: input.product.id, branch_id: input.branchId, delta: qty });
    return { id: newId(), kind: "product_update", steps, summary: `${qty} added to ${name}`, createdAt: timestamp, meta: { stockDeltas } };
  }

  // Turning a stocked product into a service clears its stock (owners and managers).
  const target = input.patch.is_service ? (input.currentStock > 0 ? 0 : undefined) : input.countTo;
  if (target !== undefined && round(target) !== round(input.currentStock)) {
    const delta = round(target - input.currentStock);
    const unitCost = Number(input.patch.cost_price ?? input.product.cost_price ?? 0);
    const purchase =
      delta > 0 && input.purchase
        ? purchaseSteps({
            businessId: input.businessId,
            branchId: input.branchId,
            userId: input.userId,
            product: input.product,
            quantity: delta,
            unitCost,
            choice: input.purchase,
            suppliers: input.suppliers ?? [],
            notes: `Stock increase for ${name}`,
            timestamp,
            staff: input.staff,
          })
        : { steps: [], link: null };
    steps.push(...purchase.steps);
    const note = input.patch.is_service
      ? "Converted to service item from product update."
      : delta > 0
        ? "Quantity increased from product update."
        : "Quantity reduced from product update.";
    steps.push({
      op: "stock_set",
      product_id: input.product.id,
      branch_id: input.branchId,
      quantity: round(target),
      unit_cost: delta > 0 && unitCost > 0 ? unitCost : null,
      notes: purchase.link ? `${note} Purchase ${purchase.link.reference}.` : note,
      purchase_id: purchase.link?.purchase_id ?? null,
      reference: purchase.link?.reference ?? null,
    });
    stockDeltas.push({ product_id: input.product.id, branch_id: input.branchId, delta });
  }
  return { id: newId(), kind: "product_update", steps, summary: `${name} updated`, createdAt: timestamp, meta: { stockDeltas } };
}

/** "Record damaged stock": stock goes down, a damage line goes into history, and the loss can come off profit. */
export function buildDamage(input: {
  businessId: string;
  branchId: string;
  userId: string;
  product: Product;
  quantity: number;
  unitCost: number;
  reason: string;
  notes: string;
  deductFromProfit: boolean;
  /** 'yyyy-mm-dd'; the time of day is now, as on the phone. */
  date: string;
}): Batch {
  const timestamp = nowIso();
  const qty = Math.max(0, round(input.quantity));
  const cost = Math.max(0, round(input.unitCost));
  const total = round(qty * cost);
  const now = new Date();
  const [y, m, d] = input.date.split("-").map(Number);
  const when = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds()).toISOString();
  const fullNotes = input.notes.trim() ? `${input.reason.trim()} · ${input.notes.trim()}` : input.reason.trim();
  const steps: Step[] = [
    { op: "stock", product_id: input.product.id, branch_id: input.branchId, delta: -qty },
    {
      op: "insert",
      table: "stock_movements",
      row: {
        id: newId(),
        business_id: input.businessId,
        branch_id: input.branchId,
        product_id: input.product.id,
        type: "damage",
        quantity: qty,
        unit_cost: cost > 0 ? cost : null,
        total_cost: total > 0 ? total : null,
        reference: "Damaged Stock",
        notes: fullNotes,
        performed_by: input.userId,
        created_at: when,
      },
    },
  ];
  let expense: Expense | undefined;
  if (input.deductFromProfit && total > 0) {
    expense = {
      id: newId(),
      business_id: input.businessId,
      branch_id: input.branchId,
      category: "damage",
      description: `Damaged Stock: ${qty}x ${input.product.name} (${input.reason})`,
      amount: total,
      payment_method: "other" as PaymentMethod,
      expense_date: input.date,
      recorded_by: input.userId,
      created_at: when,
      updated_at: timestamp,
    };
    steps.push({ op: "insert", table: "expenses", row: { ...expense } });
  }
  return {
    id: newId(),
    kind: "damage",
    steps,
    summary: `${qty} ${input.product.unit} of ${input.product.name} recorded as damaged`,
    createdAt: timestamp,
    meta: expense ? { expense } : undefined,
  };
}

/** "Delete Product" (owners and managers): hidden from stock and sales; its history is kept. */
export function buildProductRemove(product: Pick<Product, "id" | "name" | "business_id">): Batch {
  return {
    id: newId(),
    kind: "product_remove",
    steps: [{ op: "product_remove", id: product.id, business_id: product.business_id }],
    summary: `${product.name} deleted`,
    createdAt: nowIso(),
  };
}

// ─── Team, branches, business settings and profile ─────────────────────────
// Changes an owner or manager makes from the settings screens. The server
// checks every one with the same rules the phone relies on.

const adminBatch = (kind: string, steps: Step[], summary: string): Batch => ({ id: newId(), kind, steps, summary, createdAt: nowIso() });

/**
 * Removes a debt entered on its own (voice Undo, and the phone's "Delete" for a
 * debt recorded by mistake). With `withPayments` its payments go too, as on the
 * phone; without, the server refuses a debt that has payments.
 */
export function buildDebtDelete(debtId: string, name: string, opts: { withPayments?: boolean; balance?: number } = {}): Batch {
  const batch = adminBatch("debt_delete", [{ op: "debt_delete", id: debtId, with_payments: Boolean(opts.withPayments) }], `${name}'s debt removed`);
  batch.meta = { debtGone: { debtId }, dash: { sales: 0, count: 0, owed: -Number(opts.balance ?? 0) } };
  return batch;
}

/**
 * Forgives what's left of a debt (the phone's "Forgive debt"): the debt is
 * kept, settled, with the amount written off tagged on it and on its sale.
 * Earlier payments stay on record.
 */
export function buildDebtForgive(debt: CustomerDebt): Batch {
  const balance = round(Number(debt.balance || 0));
  const batch = adminBatch("debt_forgive", [{ op: "debt_forgive", id: debt.id, amount: balance, at: nowIso() }], `${debt.customer_name}'s debt forgiven`);
  batch.meta = { debtGone: { debtId: debt.id }, dash: { sales: 0, count: 0, owed: -balance } };
  return batch;
}

/** The sale a debt came from was cancelled: the sale goes, its debt and payments with it, and its items go back into stock. */
export function buildDebtSaleDelete(debt: CustomerDebt): Batch {
  const saleId = debt.sale_id!;
  const today = sameDay(debt.created_at);
  return {
    id: newId(),
    kind: "sale_delete",
    steps: [{ op: "sale_delete", sale_id: saleId }],
    summary: `Deletion of ${debt.customer_name}'s sale saved`,
    createdAt: nowIso(),
    meta: {
      replaces: { kind: "sale", id: saleId },
      debtGone: { debtId: debt.id },
      dash: { sales: today ? -Number(debt.amount_paid ?? 0) : 0, count: today ? -1 : 0, owed: -Number(debt.balance ?? 0) },
      saleDebt: { saleId, remove: true },
    },
  };
}

/** Removes an expense (the phone's Delete expense, and voice Undo). */
export function buildExpenseDelete(expenseId: string, description: string): Batch {
  const batch = adminBatch("expense_delete", [{ op: "expense_delete", id: expenseId }], `Expense "${description}" removed`);
  batch.meta = { replaces: { kind: "expense", id: expenseId } };
  return batch;
}

/** Changes an expense's details (the phone's Edit expense). */
export function buildExpenseUpdate(expense: Expense, input: { category: string; description: string; amount: number; paymentMethod: PaymentMethod; expenseDate: string }): Batch {
  const updated: Expense = {
    ...expense,
    category: input.category,
    description: input.description,
    amount: round(input.amount),
    payment_method: input.paymentMethod,
    expense_date: input.expenseDate,
    updated_at: nowIso(),
  };
  const batch = adminBatch(
    "expense_update",
    [
      {
        op: "expense_update",
        id: expense.id,
        category: updated.category,
        description: updated.description,
        amount: updated.amount,
        payment_method: updated.payment_method,
        expense_date: updated.expense_date,
      },
    ],
    "Expense updated",
  );
  batch.meta = { expense: updated, replaces: { kind: "expense", id: expense.id } };
  return batch;
}

/** A team member's details, role and branch (the phone's team member screen). */
export function buildMemberSave(input: {
  businessId: string;
  memberId: string;
  userId: string;
  fullName: string;
  phone: string;
  role?: "manager" | "cashier" | "auditor";
  branchId?: string;
}): Batch {
  const name = input.fullName.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Enter this person's full name.");
  const steps: Step[] = [{ op: "member_profile", business_id: input.businessId, user_id: input.userId, full_name: name, phone: input.phone.trim() }];
  if (input.role || input.branchId) steps.push({ op: "member_update", member_id: input.memberId, role: input.role ?? null, branch_id: input.branchId ?? null });
  return adminBatch("member_update", steps, "Changes saved");
}

export const buildMemberRemove = (memberId: string, name: string) => adminBatch("member_remove", [{ op: "member_remove", member_id: memberId }], `${name} removed from the team`);

export const buildOwnershipTransfer = (businessId: string, userId: string, name: string) =>
  adminBatch("ownership_transfer", [{ op: "ownership_transfer", business_id: businessId, user_id: userId }], `${name} is now the owner`);

export function buildBranchSave(input: { id?: string; businessId: string; name: string; address: string; phone: string; makeMain: boolean }): Batch & { branchId: string } {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Give the branch a name your team will recognise, like “Yaba” or “Main market”.");
  const id = input.id ?? newId();
  return {
    ...adminBatch("branch_save", [{ op: "branch_save", row: { id, business_id: input.businessId, name, address: input.address.trim(), phone: input.phone.trim(), is_main: input.makeMain } }], input.id ? "Branch updated" : `${name} added`),
    branchId: id,
  };
}

export const buildBranchOpen = (branchId: string, open: boolean, name: string) =>
  adminBatch("branch_open", [{ op: "branch_open", branch_id: branchId, open }], open ? `${name} reopened` : `${name} closed`);

export const buildBranchMain = (businessId: string, branchId: string, name: string) =>
  adminBatch("branch_main", [{ op: "branch_main", business_id: businessId, branch_id: branchId }], `${name} is now your main branch`);

export const buildBranchDelete = (businessId: string, branchId: string, name: string) =>
  adminBatch("branch_delete", [{ op: "branch_delete", business_id: businessId, branch_id: branchId }], `${name} deleted`);

export function buildStockTransfer(input: { businessId: string; productId: string; fromBranchId: string; toBranchId: string; quantity: number; notes: string; productName: string }): Batch {
  if (!(input.quantity > 0)) throw new Error("Enter how many to move.");
  if (input.fromBranchId === input.toBranchId) throw new Error("Choose two different branches.");
  return adminBatch(
    "stock_transfer",
    [
      {
        op: "stock_transfer",
        business_id: input.businessId,
        product_id: input.productId,
        from_branch_id: input.fromBranchId,
        to_branch_id: input.toBranchId,
        quantity: round(input.quantity),
        notes: input.notes.trim(),
      },
    ],
    `${input.quantity} ${input.productName} moved`,
  );
}

export function buildBusinessUpdate(input: { id: string; name: string; type: string; phone: string; address: string; taxRate: number }): Batch {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Business name is required.");
  return adminBatch(
    "business_update",
    [{ op: "business_update", row: { id: input.id, name, type: input.type, phone: input.phone.trim(), address: input.address.trim(), tax_rate: Math.max(0, Math.min(100, round(input.taxRate))) } }],
    "Business settings saved",
  );
}

export function buildProfileUpdate(fullName: string, phone: string): Batch {
  const name = fullName.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Name is required.");
  return adminBatch("profile_update", [{ op: "profile_update", full_name: name, phone: phone.trim() }], "Profile updated");
}

/** The phone's onboarding: a business with its Main Branch, owned by this account. */
export function buildBusinessCreate(input: { name: string; type: string; phone: string; address: string }): Batch & { businessId: string; branchId: string } {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Business name is required.");
  const businessId = newId();
  const branchId = newId();
  return {
    ...adminBatch("business_create", [{ op: "business_create", row: { id: businessId, branch_id: branchId, name, type: input.type, phone: input.phone.trim(), address: input.address.trim() } }], `${name} is ready`),
    businessId,
    branchId,
  };
}
