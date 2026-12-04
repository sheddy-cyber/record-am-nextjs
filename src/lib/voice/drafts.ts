// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - editing voice drafts on the card
// Totals are always worked out here from the lines, never typed or taken
// from the model. No runtime imports: unit-tested from Node.
// ============================================================

import type { PaymentDraft, SaleDraft, SaleLine, VoiceDraft } from './types';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Recomputes a sale's line totals, total and balance after an edit. */
export function recalcSale(d: SaleDraft, paidEdited = false): SaleDraft {
  const lines: SaleLine[] = d.lines.map((l) => ({
    ...l,
    stockQty: round2(l.quantity * l.stockFactor),
    lineTotal: round2(l.quantity * l.unitPrice),
  }));
  const subtotal = round2(lines.reduce((n, l) => n + l.lineTotal, 0));
  const discount = Math.min(Math.max(0, d.discount), subtotal);
  const total = round2(subtotal - discount);
  const wasFullyPaid = d.amountOwed <= 0;
  let amountPaid = paidEdited ? d.amountPaid : wasFullyPaid ? total : Math.min(d.amountPaid, total);
  amountPaid = Math.max(0, Math.min(amountPaid, total));
  let cashAmount = d.cashAmount;
  let transferAmount = d.transferAmount;
  if (d.paymentMethod === 'mixed' && cashAmount !== undefined) {
    cashAmount = Math.min(cashAmount, amountPaid);
    transferAmount = round2(amountPaid - cashAmount);
  }
  const issues = lines
    .filter((l) => !l.isService && l.available !== null && l.stockQty > l.available + 1e-9)
    .map((l) => `Only ${l.available} in stock for ${l.name}.`);
  return { ...d, lines, subtotal, discount, total, amountPaid, amountOwed: round2(total - amountPaid), cashAmount, transferAmount, issues };
}

/** Reasons the draft cannot be saved yet (shown on the card; Save stays off). */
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
      break;
    case 'new_debt':
      if (!d.customer.name.trim()) out.push('Add who owes.');
      if (!(d.amount > 0)) out.push('Enter the amount owed.');
      break;
    case 'debt_payment':
      if (!(d.amount > 0)) out.push('Enter the amount paid.');
      if (d.amount > d.totalOwed + 0.5 && !out.some((x) => x.includes('only owes'))) out.push(`More than the ₦${d.totalOwed.toLocaleString('en-NG')} owed.`);
      break;
    case 'expense':
      if (!(d.amount > 0)) out.push('Enter the amount spent.');
      if (!d.description.trim()) out.push('Add a short description.');
      break;
  }
  return Array.from(new Set(out));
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
  const issues = amount > d.totalOwed + 0.5 ? [`${d.customer.name} only owes ₦${d.totalOwed.toLocaleString('en-NG')}.`] : [];
  return { ...d, amount, allocations, issues };
}
