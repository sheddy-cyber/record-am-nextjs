// Copied from the Record Am phone app (lib/voice/drafts.ts). Keep the two in step.
// ============================================================
// RECORD AM - editing voice drafts on the card
// Totals, what was paid and what is owed are always worked out here from
// what the card shows, the same way as the engine (lib/voice/engine/build.ts)
// and the manual forms. Every edit runs the checks again, so a warning goes
// away when the figure is fixed. No runtime imports outside the engine:
// unit-tested from Node.
// ============================================================

import { accountTakes, lineTotalOf, spreadTotal } from './engine/build';
import { findDates } from './engine/dates';
import { tokenize } from './engine/text';
import type { DebtDraft, DraftAccount, Origin, PaymentDraft, SaleDraft, SaleLine, StockDraft, StockLine, VoiceDraft, VoicePayMethod } from './engine/types';

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

const NEW_CUSTOMER = /is not in your customers/;
const LINE_CHECK = /is far from your price|is a lot\. Check the quantity/;
const STALE_NOTE = /^(Paid worked out|Owing worked out|Price worked out|Price taken as|Discount of|Prices raised)/;
const QUANTITY_NOTE = /^Quantity taken as 1/;
/** The engine's checks on a named account ("fits more than one of your accounts"). */
const ACCOUNT_CHECK = /fits more than one of your|is set up for transfers, not POS|is set up as a POS terminal, not for transfers|said is no longer in your list/;

/** Whether this payment is paid into an account (transfer, POS, or a split's transfer part). */
export const takesAccount = (m: VoicePayMethod) => m === 'transfer' || m === 'pos' || m === 'mixed';

/**
 * The account kept after the payment type changes: one that cannot take the
 * new type (a bank account after switching to POS, any account for cash) is
 * dropped, as the forms only list accounts that take the chosen type.
 */
function fitAccount<T extends SaleDraft | PaymentDraft>(d: T): T {
  const account = d.account && accountTakes(d.account, d.paymentMethod) ? d.account : null;
  const warnings = takesAccount(d.paymentMethod) ? d.warnings : d.warnings.filter((w) => !ACCOUNT_CHECK.test(w));
  return { ...d, account, warnings };
}

/** The account picked on the card (or none): any check about the account said goes with it. */
export function withAccount<T extends SaleDraft | PaymentDraft>(d: T, account: DraftAccount | null): T {
  return { ...d, account, warnings: d.warnings.filter((w) => !ACCOUNT_CHECK.test(w)) };
}

/** Price and quantity checks for sale lines (also made by the engine). */
function saleLineChecks(lines: SaleLine[]) {
  const issues: string[] = [];
  const warnings: string[] = [];
  for (const l of lines) {
    if (!l.isService && l.available !== null && l.stockQty > l.available + 1e-9) {
      issues.push(l.available <= 0 ? `${l.name} is out of stock.` : `Only ${l.available} of ${l.name} in stock.`);
    }
    if (l.priceFrom !== 'catalogue' && l.listPrice > 0 && (l.unitPrice >= l.listPrice * 3 || l.unitPrice <= l.listPrice / 3)) {
      warnings.push(`${money(l.unitPrice)} for ${l.unit === 'piece' || l.quantity === 1 ? 'one' : `one ${l.unit}`} ${l.name} is far from your price of ${money(l.listPrice)}.`);
    }
    if (l.quantity > 1000) warnings.push(`${l.quantity} ${l.name} is a lot. Check the quantity.`);
  }
  return { issues, warnings };
}

/**
 * Recomputes a sale after an edit. `edited` says which money box the user
 * typed in: the other one is worked out from the total. Otherwise what was
 * said is kept (a said "owes 1000" stays 1000 when the price changes).
 */
export function recalcSale(d: SaleDraft, edited?: 'paid' | 'owed'): SaleDraft {
  const lines: SaleLine[] = d.lines.map((l) => ({
    ...l,
    stockQty: round2(l.quantity * l.stockFactor),
    lineTotal: lineTotalOf(l),
  }));
  let subtotal = round2(lines.reduce((n, l) => n + l.lineTotal, 0));
  let discount = clamp(round2(d.discount), 0, subtotal);
  let total = round2(subtotal - discount);
  const raised: string[] = [];
  if (edited === 'paid' && total > 0 && d.amountPaid > total + 0.005) {
    // More paid than the total: what was paid is the sale, as the sale form saves "Extra paid":
    // no discount, and the prices go up in proportion.
    discount = 0;
    spreadTotal(lines, round2(d.amountPaid));
    subtotal = round2(lines.reduce((n, l) => n + l.lineTotal, 0));
    total = subtotal;
    raised.push(`Prices raised to match the ${money(d.amountPaid)} paid.`);
  }
  let amountPaid: number;
  let amountOwed: number;
  let paidFrom: Origin = d.paidFrom;
  let owedFrom: Origin = d.owedFrom;
  if (edited === 'paid') {
    amountPaid = clamp(round2(d.amountPaid), 0, total);
    amountOwed = round2(total - amountPaid);
    paidFrom = 'said';
    owedFrom = 'worked_out';
  } else if (edited === 'owed') {
    amountOwed = clamp(round2(d.amountOwed), 0, total);
    amountPaid = round2(total - amountOwed);
    owedFrom = 'said';
    paidFrom = 'worked_out';
  } else if (d.amountOwed <= 0) {
    amountPaid = total;
    amountOwed = 0;
  } else if (d.owedFrom === 'said') {
    amountOwed = clamp(d.amountOwed, 0, total);
    amountPaid = round2(total - amountOwed);
  } else {
    amountPaid = clamp(d.amountPaid, 0, total);
    amountOwed = round2(total - amountPaid);
  }
  let cashAmount = d.cashAmount;
  let transferAmount = d.transferAmount;
  if (d.paymentMethod === 'mixed') {
    cashAmount = clamp(round2(cashAmount ?? amountPaid), 0, amountPaid);
    transferAmount = round2(amountPaid - cashAmount);
  } else {
    cashAmount = undefined;
    transferAmount = undefined;
  }
  const checks = saleLineChecks(lines);
  const fitted = fitAccount(d);
  const warnings = fitted.warnings.filter((w) => !LINE_CHECK.test(w) && !NEW_CUSTOMER.test(w));
  if (d.customer?.isNew) warnings.unshift(`${d.customer.name} is not in your customers. They will be added as a new customer.`);
  return {
    ...d,
    account: fitted.account,
    lines,
    subtotal,
    discount,
    total,
    amountPaid,
    amountOwed,
    paidFrom,
    owedFrom,
    cashAmount,
    transferAmount,
    dueDate: amountOwed > 0 ? d.dueDate : undefined,
    issues: checks.issues,
    warnings: [...warnings, ...checks.warnings],
    // "Quantity taken as 1" stays until no line is 1 any more (it was changed on the card).
    notes: [...(edited ? d.notes.filter((n) => !STALE_NOTE.test(n) && !(raised.length && /discount/i.test(n))) : d.notes).filter((n) => !QUANTITY_NOTE.test(n) || lines.some((l) => l.quantity === 1)), ...raised],
  };
}

/** Recomputes a stock draft's costs and what is paid to or owed to the supplier. */
export function recalcStock(d: StockDraft, edited?: 'paid' | 'owed'): StockDraft {
  const lines: StockLine[] = d.lines.map((l) => ({ ...l, lineCost: round2(l.quantity * l.unitCost) }));
  const totalCost = round2(lines.reduce((n, l) => n + l.lineCost, 0));
  let amountPaid: number;
  let amountOwed: number;
  let paidFrom = d.paidFrom;
  if (edited === 'paid') {
    amountPaid = clamp(round2(d.amountPaid), 0, totalCost);
    amountOwed = round2(totalCost - amountPaid);
    paidFrom = 'said';
  } else if (edited === 'owed') {
    amountOwed = clamp(round2(d.amountOwed), 0, totalCost);
    amountPaid = round2(totalCost - amountOwed);
    paidFrom = 'worked_out';
  } else if (d.amountOwed <= 0) {
    amountPaid = totalCost;
    amountOwed = 0;
  } else {
    amountPaid = clamp(d.amountPaid, 0, totalCost);
    amountOwed = round2(totalCost - amountPaid);
  }
  const warnings = d.warnings.filter((w) => !/you would sell at a loss|add up to/.test(w));
  for (const l of lines) {
    if (l.sellingPrice > 0 && l.unitCost > l.sellingPrice) warnings.push(`${l.name} costs ${money(l.unitCost)} but sells for ${money(l.sellingPrice)}: you would sell at a loss.`);
  }
  return { ...d, lines, totalCost, amountPaid, amountOwed, paidFrom, warnings };
}

/** Re-spreads a payment over the oldest debts first after the amount is edited. */
export function reallocatePayment(d: PaymentDraft, amount: number): PaymentDraft {
  let left = Math.min(amount, d.totalOwed);
  const allocations = d.openDebts
    .map((debt) => {
      const take = round2(Math.min(left, debt.balance));
      left = round2(left - take);
      return { debtId: debt.debtId, amount: take, balanceBefore: debt.balance };
    })
    .filter((a) => a.amount > 0);
  const issues = amount > d.totalOwed + 0.5 ? [`${d.customer.name} only owes ${money(d.totalOwed)}.`] : [];
  return { ...withSplit({ ...d, amount }), amountFrom: 'said', allocations, issues };
}

/** Keeps a split payment's cash and transfer parts adding up to the amount. */
export function withSplit(d: PaymentDraft): PaymentDraft {
  if (d.paymentMethod !== 'mixed') return fitAccount({ ...d, cashAmount: undefined, transferAmount: undefined });
  const cash = clamp(round2(d.cashAmount ?? d.amount), 0, d.amount);
  return fitAccount({ ...d, cashAmount: cash, transferAmount: round2(d.amount - cash) });
}

/** A debt with the new-customer warning kept in step with the name. */
export function withDebtCustomer(d: DebtDraft, customer: DebtDraft['customer']): DebtDraft {
  const warnings = d.warnings.filter((w) => !NEW_CUSTOMER.test(w));
  if (customer.isNew && customer.name) warnings.unshift(`${customer.name} is not in your customers. They will be added as a new customer.`);
  return { ...d, customer, warnings };
}

/**
 * A day typed on the card: "2026-12-20", "yesterday", "next Friday", "15th".
 * `sense` says whether a past or a coming day is meant when it could be either.
 */
export function readDay(text: string, today: string, sense: 'past' | 'future'): string | null {
  const t = text.trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const found = findDates(tokenize(t), today)[0];
  if (!found) return null;
  return sense === 'future' && found.sense === 'either' ? found.futureIso ?? found.iso : found.iso;
}

/** Reasons the draft cannot be saved yet (shown in red on the card; Save stays off). */
export function draftProblems(d: VoiceDraft): string[] {
  const out = [...d.issues];
  switch (d.kind) {
    case 'sale':
      if (!d.lines.length) out.push('Add at least one item.');
      d.lines.forEach((l) => {
        if (!(l.quantity > 0)) out.push(`Enter how many ${l.name}.`);
        if (!(l.unitPrice > 0)) out.push(`Enter a price for ${l.name}.`);
      });
      if (d.amountOwed > 0 && !d.customer?.name.trim()) out.push('Add who is owing.');
      break;
    case 'add_stock':
      d.lines.forEach((l) => {
        if (!(l.quantity > 0)) out.push(`Enter how many ${l.name}.`);
        if (!(l.sellingPrice > 0)) out.push(`Enter a selling price for ${l.name}.`);
        if (l.costChoiceNeeded && !l.costStrategy) out.push(`Choose how to value ${l.name}.`);
      });
      if (d.amountOwed > 0 && !d.supplier?.trim()) out.push('Add the supplier you owe.');
      break;
    case 'new_debt':
      if (!d.customer.name.trim()) out.push('Add who owes.');
      if (!(d.amount > 0)) out.push('Enter the amount owed.');
      break;
    case 'debt_payment':
      if (!(d.amount > 0)) out.push('Enter the amount paid.');
      if (d.amount > d.totalOwed + 0.5 && !out.some((x) => x.includes('only owes'))) out.push(`More than the ${money(d.totalOwed)} owed.`);
      break;
    case 'expense':
      if (!(d.amount > 0)) out.push('Enter the amount spent.');
      if (!d.description.trim()) out.push('Add a short description.');
      break;
  }
  return Array.from(new Set(out));
}
