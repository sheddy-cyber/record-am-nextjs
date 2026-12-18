// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: approved drafts → what the forms save
//
// The same inputs the manual screens pass to the record services, worked
// out the same way (cart lines as record-sale.tsx builds them, one
// repayment per debt as record-payment.tsx saves them…), so a record made by
// voice is identical to one typed in. Pure: execute.ts adds the business,
// branch and user, then calls the services; tests compare it to the forms.
// ============================================================

import { getDefaultBundleSize, getSaleUnitOption, usesCustomBundleSize } from '@/lib/shared/saleUnits';
import type { DebtDraft, ExpenseDraft, PaymentDraft, SaleDraft, StockDraft } from './types';

const roundAmount = (n: number) => Number(n.toFixed(2));

/** The product fields the sale cart needs (a subset of the app's Product). */
export interface CartProduct {
  id: string;
  name: string;
  unit: string;
  selling_price: number;
  cost_price?: number;
  is_service?: boolean;
}

export interface CartLine<P extends CartProduct> {
  product: P;
  quantity: number;
  stock_quantity: number;
  sale_unit: string;
  unit_price: number;
  discount_amount: number;
  total_price: number;
  bundle_size?: number;
  base_sale_unit: string;
  uses_custom_bundle: boolean;
}

/** One cart line exactly as the sale form's buildCartItem makes it. */
export function cartLine<P extends CartProduct>(product: P, quantity: number, saleUnit: string, discountAmount: number, unitPrice: number): CartLine<P> {
  const bundleSize = getDefaultBundleSize(product);
  const normalizedBundleSize = usesCustomBundleSize(product) ? Math.max(bundleSize ?? 1, 1) : bundleSize;
  const unitOption = getSaleUnitOption(product, saleUnit, normalizedBundleSize);
  const price = roundAmount(Math.max(unitPrice, 0));
  const subtotal = roundAmount(quantity * price);
  const discount = roundAmount(Math.min(Math.max(discountAmount, 0), subtotal));
  return {
    product,
    quantity,
    stock_quantity: roundAmount(quantity * unitOption.stockFactor),
    sale_unit: saleUnit,
    unit_price: price,
    discount_amount: discount,
    total_price: roundAmount(subtotal - discount),
    bundle_size: normalizedBundleSize,
    base_sale_unit: product.unit,
    uses_custom_bundle: usesCustomBundleSize(product),
  };
}

/**
 * A discount on the whole sale, put on the lines in proportion to their
 * amounts (the last line takes what is left), as the form keeps discounts.
 */
export function spreadDiscount(lineAmounts: number[], discount: number): number[] {
  const total = lineAmounts.reduce((n, a) => n + a, 0);
  let left = roundAmount(discount);
  return lineAmounts.map((a, i) => {
    if (i === lineAmounts.length - 1) return left;
    const share = total > 0 ? roundAmount((a / total) * discount) : 0;
    left = roundAmount(left - share);
    return share;
  });
}

export interface SaleFields<P extends CartProduct> {
  cart: CartLine<P>[];
  customerName: string;
  customerPhone: string;
  paymentMethod: 'cash' | 'transfer' | 'pos' | 'mixed';
  cashAmount?: number;
  transferAmount?: number;
  paymentAccountId?: string;
  bankName?: string;
  notes?: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  amountOwed: number;
  paymentStatus: 'paid' | 'partial' | 'credit';
  dueDate?: string;
  createdAt?: string;
}

/**
 * The totals the sale form works out from its cart and the "amount paid"
 * box (record-sale.tsx handleSave), for a cart and a paid amount.
 */
export function saleTotals<P extends CartProduct>(
  cart: CartLine<P>[],
  paid: number,
  split?: { cash: number; transfer: number },
): Pick<SaleFields<P>, 'subtotal' | 'discountAmount' | 'totalAmount' | 'amountPaid' | 'amountOwed' | 'paymentStatus' | 'cashAmount' | 'transferAmount'> {
  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
  const totalDiscount = cart.reduce((sum, item) => sum + item.discount_amount, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.total_price, 0);
  const amountOwed = Math.max(0, roundAmount(cartTotal - paid));
  const paymentStatus = paid >= cartTotal ? 'paid' : paid > 0 ? 'partial' : 'credit';
  return {
    subtotal: roundAmount(subtotal),
    discountAmount: roundAmount(totalDiscount),
    totalAmount: roundAmount(cartTotal),
    amountPaid: roundAmount(paid),
    amountOwed: roundAmount(amountOwed),
    paymentStatus,
    cashAmount: split ? roundAmount(split.cash) : undefined,
    transferAmount: split ? roundAmount(split.transfer) : undefined,
  };
}

/**
 * The sale form's "Extra paid" (record-sale.tsx handleSave): when more than the
 * cart total is paid, what was paid is the sale. Each line's total goes up in
 * proportion (the last line takes the rounding), its price is that total over
 * the quantity, and there is no discount.
 */
export function withHigherPayment<P extends CartProduct>(cart: CartLine<P>[], paid: number): CartLine<P>[] {
  const cartTotal = cart.reduce((sum, item) => sum + item.total_price, 0);
  if (!(paid > cartTotal && cartTotal > 0) || cart.length === 0) return cart;
  const total = roundAmount(paid);
  let remaining = total;
  return cart.map((item, index) => {
    let itemTotal: number;
    if (index === cart.length - 1) itemTotal = remaining;
    else {
      itemTotal = roundAmount((item.total_price / cartTotal) * total);
      remaining = roundAmount(remaining - itemTotal);
    }
    const unitPrice = item.quantity > 0 ? roundAmount(itemTotal / item.quantity) : item.unit_price;
    return { ...item, unit_price: unitPrice, total_price: itemTotal, discount_amount: 0 };
  });
}

const dayToIso = (day?: string) => (day ? new Date(`${day}T12:00:00`).toISOString() : undefined);

/** The account a transfer, POS or split payment went into, as the forms save it (none for cash). */
const accountFields = (method: string, account: { id: string; name: string } | null | undefined) =>
  account && (method === 'transfer' || method === 'pos' || method === 'mixed') ? { paymentAccountId: account.id, bankName: account.name } : { paymentAccountId: undefined, bankName: undefined };

/** A sale draft as the sale form would save it. */
export function saleFields<P extends CartProduct>(draft: SaleDraft, productOf: (id: string) => P): SaleFields<P> {
  const discounts = spreadDiscount(
    draft.lines.map((l) => roundAmount(l.quantity * l.unitPrice)),
    draft.discount,
  );
  let kept = false;
  const typed = draft.lines.map((l, i) => {
    const line = cartLine(productOf(l.productId), l.quantity, l.unit, discounts[i], l.unitPrice);
    // A price worked out from what was paid ("3 for ₦1,000": ₦333.33 each) keeps its line
    // total to the kobo, as the form's "Extra paid" lines do.
    const exact = roundAmount(l.lineTotal);
    if (discounts[i] === 0 && exact !== line.total_price && Math.abs(l.lineTotal - l.quantity * l.unitPrice) <= Math.abs(l.quantity) * 0.005 + 1e-6) {
      kept = true;
      return { ...line, unit_price: l.quantity > 0 ? roundAmount(exact / l.quantity) : line.unit_price, total_price: exact };
    }
    return line;
  });
  const split = draft.paymentMethod === 'mixed' ? { cash: draft.cashAmount ?? 0, transfer: draft.transferAmount ?? 0 } : undefined;
  // More paid than the total: the sale is what was paid (there is no change), as the form saves it.
  const cart = withHigherPayment(typed, draft.amountPaid);
  const higher = cart !== typed;
  const totals = saleTotals(cart, draft.amountPaid, split);
  if (higher || kept) totals.subtotal = roundAmount(totals.totalAmount + totals.discountAmount);
  if (higher) {
    totals.subtotal = totals.totalAmount;
    totals.discountAmount = 0;
    totals.amountOwed = 0;
    totals.paymentStatus = 'paid';
  }
  return {
    cart,
    customerName: draft.customer?.name ?? '',
    customerPhone: '',
    paymentMethod: draft.paymentMethod,
    ...accountFields(draft.paymentMethod, draft.account),
    notes: draft.note,
    ...totals,
    // Said by voice; the sale form has no box for these.
    dueDate: draft.amountOwed > 0 ? draft.dueDate : undefined,
    createdAt: dayToIso(draft.date),
  };
}

/** A debt draft as the debt form saves it (the form asks what the debt is for). */
export function debtFields(draft: DebtDraft, transcript: string) {
  return {
    customerName: draft.customer.name.trim(),
    customerPhone: undefined as string | undefined,
    amount: draft.amount,
    dueDate: draft.dueDate || undefined,
    notes: (draft.note?.trim() || `By voice: "${transcript.slice(0, 160)}"`) as string | undefined,
  };
}

/** One repayment per debt paid, oldest first, as the payment form saves them one at a time. */
export function repaymentFields(draft: PaymentDraft) {
  let cashLeft = draft.paymentMethod === 'mixed' ? draft.cashAmount ?? 0 : 0;
  return draft.allocations.map((part) => {
    let cashAmount: number | undefined;
    let transferAmount: number | undefined;
    let method = draft.paymentMethod;
    if (draft.paymentMethod === 'mixed') {
      cashAmount = roundAmount(Math.min(cashLeft, part.amount));
      transferAmount = roundAmount(part.amount - cashAmount);
      cashLeft = roundAmount(cashLeft - cashAmount);
      // A part that is all one kind is saved as that kind, as the form would.
      if (transferAmount === 0) method = 'cash';
      else if (cashAmount === 0) method = 'transfer';
      if (method !== 'mixed') {
        cashAmount = undefined;
        transferAmount = undefined;
      }
    }
    return {
      debtId: part.debtId,
      amount: part.amount,
      paymentMethod: method,
      cashAmount,
      transferAmount,
      ...(accountFields(method, draft.account) as { paymentAccountId: string | undefined; bankName: string | undefined }),
      notes: 'Recorded by voice' as string | undefined,
    };
  });
}

/** An expense draft as the expense form saves it. */
export function expenseFields(draft: ExpenseDraft, today: string) {
  return {
    category: draft.category,
    description: draft.description.trim(),
    amount: draft.amount,
    paymentMethod: draft.paymentMethod,
    expenseDate: draft.date ?? today,
  };
}

/**
 * Stock lines, each with the purchase behind it, as the stock screen records
 * one purchase per product. What was paid to the supplier is shared over the
 * lines in proportion to their cost (the last line takes what is left).
 */
export function stockFields(draft: StockDraft) {
  const costs = draft.lines.map((l) => roundAmount(l.quantity * l.unitCost));
  const owedShares = spreadDiscount(costs, Math.max(0, draft.amountOwed));
  return {
    lines: draft.lines.map((l, i) => ({
      productId: l.productId,
      name: l.name,
      isNew: l.isNew,
      quantity: l.quantity,
      unit: l.unit,
      unitCost: l.unitCost,
      sellingPrice: l.sellingPrice,
      sellingSaid: l.sellingFrom === 'said',
      costStrategy: l.costStrategy ?? 'new',
      purchase: {
        record: true,
        supplierName: draft.supplier ?? '',
        supplierId: draft.supplierId,
        paidInFull: owedShares[i] <= 0,
        amountPaid: roundAmount(Math.max(0, costs[i] - owedShares[i])),
      },
    })),
    purchaseDate: draft.date,
  };
}
