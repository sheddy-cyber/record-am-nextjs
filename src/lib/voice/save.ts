"use client";

// Saving approved voice drafts (the phone's lib/voice/execute.ts). Each draft
// is turned into exactly what the manual form would save (./engine/records,
// the same code the phone uses) and saved through the web's own builders. Each draft's batches are built once and kept by the
// draft's key: a double click or a retry after a slow network sends the same
// batch again, which the server applies only once.

import { branchStock, localDateString } from "@/lib/data/queries";
import {
  buildDebt,
  buildDebtDelete,
  buildExpense,
  buildExpenseDelete,
  buildNewProduct,
  buildRepayment,
  buildRepaymentDelete,
  buildRestock,
  buildSale,
  buildSaleDelete,
  newId,
  submitBatch,
  type Batch,
  type Step,
} from "@/lib/data/save";
import type { CartItem, Customer, CustomerDebt, Product, RevenueActivity, Supplier } from "@/lib/shared/types";
import { debtFields, expenseFields, repaymentFields, saleFields, stockFields } from "./engine/records";
import type { VoiceDraft } from "./types";

const money = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

export interface SaveContext {
  businessId: string;
  branchId: string;
  userId: string;
  canManageStock: boolean;
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  debts: CustomerDebt[];
}

export interface SavedVoiceRecord {
  key: string;
  summary: string;
  /** True when it waits on this device to be sent (offline). */
  queued: boolean;
  /** What takes it back (Undo), newest record first when several are undone. */
  undo: Batch[];
}

// ─── Undo (the phone's undoVoiceRecord) ─────────────────────────────────────

type Row = Record<string, unknown>;
const rowsOf = (batch: Batch, table: string): Row[] =>
  batch.steps.filter((s) => s.op === "insert" && s.table === table).map((s) => s.row as Row);
const undoBatch = (kind: string, steps: Step[], summary: string): Batch => ({ id: newId(), kind, steps, summary, createdAt: new Date().toISOString() });

/** The batches that take back what these batches saved, in the order to send them. */
function undoFor(draft: VoiceDraft, batches: Batch[], ctx: SaveContext): Batch[] {
  const out: Batch[] = [];
  for (const batch of [...batches].reverse()) {
    switch (draft.kind) {
      case "sale": {
        const sale = rowsOf(batch, "sales")[0];
        if (!sale) break;
        const items = rowsOf(batch, "sale_items").map((i) => ({
          product_id: i.product_id as string,
          product_name: "",
          quantity: Number(i.stock_quantity ?? i.quantity),
          total_price: Number(i.total_price),
        }));
        const activity = {
          id: sale.id as string,
          sale_id: sale.id as string,
          kind: "sale",
          reference: sale.sale_number as string,
          customer_name: draft.customer?.name ?? "Walk-in Customer",
          total_amount: Number(sale.total_amount),
          amount_paid: Number(sale.amount_paid),
          amount_owed: Number(sale.amount_owed),
          payment_status: sale.payment_status as string,
          payment_method: sale.payment_method as string,
          created_at: sale.created_at as string,
          items,
        } as unknown as RevenueActivity;
        out.push(buildSaleDelete(activity, ctx.branchId, ctx.products));
        break;
      }
      case "debt_payment": {
        const row = rowsOf(batch, "debt_repayments")[0];
        const shown = (batch.meta as { activity?: RevenueActivity } | undefined)?.activity;
        if (row && shown) out.push(buildRepaymentDelete({ ...shown, id: row.id as string }));
        break;
      }
      case "new_debt": {
        const row = rowsOf(batch, "customer_debts")[0];
        if (row) out.push(buildDebtDelete(row.id as string, draft.customer.name));
        break;
      }
      case "expense": {
        const row = rowsOf(batch, "expenses")[0];
        if (row) out.push(buildExpenseDelete(row.id as string, draft.description));
        break;
      }
      case "add_stock": {
        // The purchase takes its stock with it; then the new product goes, or
        // a restocked product gets its earlier prices back.
        const purchase = rowsOf(batch, "purchases")[0];
        const newProduct = rowsOf(batch, "products")[0];
        const steps: Step[] = [];
        if (purchase) steps.push({ op: "purchase_delete", purchase_id: purchase.id });
        if (newProduct) {
          steps.push({ op: "product_remove", id: newProduct.id, business_id: ctx.businessId });
        } else {
          const prices = batch.steps.find((s) => s.op === "product_prices");
          const before = prices ? ctx.products.find((p) => p.id === prices.id) : undefined;
          if (before) {
            steps.push({ op: "product_prices", id: before.id, cost_price: Number(before.cost_price ?? 0), selling_price: Number(before.selling_price ?? 0) });
            if (batch.steps.some((s) => s.op === "sale_items_cost")) steps.push({ op: "sale_items_cost", product_id: before.id, cost_price: Number(before.cost_price ?? 0) });
          }
        }
        if (steps.length) out.push(undoBatch("purchase_delete", steps, "Stock from voice taken back"));
        break;
      }
    }
  }
  return out;
}

/** Takes back one saved record. */
export async function undoVoiceRecord(record: SavedVoiceRecord, ctx: Pick<SaveContext, "userId" | "businessId" | "branchId">) {
  for (const batch of record.undo) await submitBatch(batch, { userId: ctx.userId, businessId: ctx.businessId, branchId: ctx.branchId });
  sent.delete(record.key);
}

const built = new Map<string, { draft: string; batches: Batch[]; summary: string }>();
const sent = new Map<string, SavedVoiceRecord>();

function productById(ctx: SaveContext, id: string): Product {
  const product = ctx.products.find((p) => p.id === id);
  if (!product) throw new Error("That product is no longer in your list. Refresh and try again.");
  return product;
}

function buildFor(draft: VoiceDraft, ctx: SaveContext, transcript: string): { batches: Batch[]; summary: string } {
  const base = { businessId: ctx.businessId, branchId: ctx.branchId, userId: ctx.userId };
  switch (draft.kind) {
    case "sale": {
      // The same cart, totals and payment status the sale form saves (./engine/records).
      const fields = saleFields(draft, (id) => productById(ctx, id));
      const batch = buildSale({ ...base, ...fields, cart: fields.cart as CartItem[], customers: ctx.customers });
      return {
        batches: [batch],
        summary: `Sale ${batch.saleNumber} · ${money(fields.totalAmount)}${fields.amountOwed > 0 ? ` (${money(fields.amountOwed)} owed)` : ""}`,
      };
    }
    case "add_stock": {
      if (!ctx.canManageStock) throw new Error("Only an owner or manager can add stock.");
      const fields = stockFields(draft);
      // One purchase per product, as the stock screen records it.
      const batches = fields.lines.map((line) => {
        if (line.isNew || !line.productId) {
          return buildNewProduct({
            ...base,
            product: { name: line.name, unit: line.unit, cost_price: line.unitCost, selling_price: line.sellingPrice, reorder_level: 5, is_service: false },
            openingQuantity: line.quantity,
            purchase: line.purchase,
            purchaseDate: fields.purchaseDate,
            suppliers: ctx.suppliers,
          });
        }
        const source = draft.lines.find((l) => l.productId === line.productId);
        if (source?.costChoiceNeeded && !source.costStrategy) throw new Error(`Choose how to value ${line.name} at the new buying price.`);
        const product = productById(ctx, line.productId);
        return buildRestock({
          ...base,
          product,
          currentStock: branchStock(product, ctx.branchId),
          quantity: line.quantity,
          unitCost: line.unitCost,
          costStrategy: line.costStrategy,
          sellingPrice: line.sellingSaid ? line.sellingPrice : undefined,
          purchase: line.purchase,
          purchaseDate: fields.purchaseDate,
          suppliers: ctx.suppliers,
          notes: "Restocked by voice.",
        });
      });
      const count = draft.lines.reduce((n, l) => n + l.quantity, 0);
      const unit = draft.lines.length === 1 ? draft.lines[0].unit : "item";
      return {
        batches,
        summary: `Stock added · ${count} ${unit}${count === 1 ? "" : "s"}${draft.amountOwed > 0 ? ` (${money(draft.amountOwed)} owed to ${draft.supplier})` : ""}`,
      };
    }
    case "new_debt": {
      const fields = debtFields(draft, transcript);
      return {
        batches: [buildDebt({ businessId: ctx.businessId, branchId: ctx.branchId, ...fields, customerPhone: fields.customerPhone ?? "", customers: ctx.customers })],
        summary: `Debt · ${fields.customerName} owes ${money(fields.amount)}`,
      };
    }
    case "debt_payment": {
      const parts = repaymentFields(draft);
      // Check every debt first, so a changed debt stops the whole payment, not half of it.
      const debts = parts.map((part) => {
        const debt = ctx.debts.find((d) => d.id === part.debtId);
        if (!debt || Number(debt.balance) + 0.001 < part.amount) throw new Error(`${draft.customer.name}'s debt changed. Close this and try again.`);
        return debt;
      });
      const batches = parts.map((part, i) =>
        buildRepayment({
          userId: ctx.userId,
          debt: debts[i],
          amount: part.amount,
          paymentMethod: part.paymentMethod,
          cashAmount: part.cashAmount,
          transferAmount: part.transferAmount,
          paymentAccountId: part.paymentAccountId,
          bankName: part.bankName,
          notes: part.notes,
        }),
      );
      return { batches, summary: `Payment · ${draft.customer.name} paid ${money(draft.amount)}` };
    }
    case "expense": {
      const fields = expenseFields(draft, localDateString());
      return { batches: [buildExpense({ ...base, ...fields })], summary: `Expense · ${fields.description} ${money(fields.amount)}` };
    }
  }
}

/** Saves one approved draft. Returns the earlier result if this key was already saved. */
export async function saveVoiceDraft(draft: VoiceDraft, key: string, transcript: string, ctx: SaveContext): Promise<SavedVoiceRecord> {
  const earlier = sent.get(key);
  if (earlier) return earlier;
  if (draft.issues.length > 0) throw new Error(draft.issues[0]);
  const fingerprint = JSON.stringify(draft);
  let plan = built.get(key);
  if (!plan || plan.draft !== fingerprint) {
    plan = { draft: fingerprint, ...buildFor(draft, ctx, transcript) };
    built.set(key, plan);
  }
  let queued = false;
  for (const batch of plan.batches) {
    const state = await submitBatch(batch, { userId: ctx.userId, businessId: ctx.businessId, branchId: ctx.branchId });
    if (state === "queued") queued = true;
  }
  const record: SavedVoiceRecord = { key, summary: plan.summary, queued, undo: undoFor(draft, plan.batches, ctx) };
  sent.set(key, record);
  built.delete(key);
  return record;
}
