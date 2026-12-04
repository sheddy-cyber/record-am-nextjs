/**
 * A customer statement: every sale and every debt payment in date order, with
 * the balance the customer owed after each one.
 *
 *   Sale S-2001      charged ₦96,000   paid ₦40,000   balance ₦56,000
 *   Payment PAY-1A2B                   paid ₦20,000   balance ₦36,000
 *   Debt forgiven                 forgiven ₦36,000   balance ₦0
 *
 * A sale adds what was left unpaid at the counter; a payment takes off what
 * was paid; a forgiven debt takes off the amount written off (recorded when it
 * was forgiven, or for older records whatever was still owed on that sale).
 * When a period is chosen, earlier records are summed into an opening
 * balance, so the running balance is right from the first line shown.
 *
 * Kept free of app imports so it can be unit tested with plain Node.
 */

export interface StatementSaleInput {
  id: string;
  reference: string;
  description: string;
  created_at: string;
  total: number;
  /** Paid at the counter when the sale was made. */
  paidAtSale: number;
  forgiven?: boolean;
  /** How much was written off, if recorded. */
  forgivenAmount?: number | null;
  /** When it was forgiven, if recorded. */
  forgivenAt?: string | null;
}

export interface StatementPaymentInput {
  id: string;
  reference: string;
  created_at: string;
  amount: number;
  /** The sale this payment went towards, if any. */
  saleId?: string | null;
  saleReference?: string | null;
}

export type StatementEntryKind = 'sale' | 'payment' | 'forgiven';

export interface StatementEntry {
  kind: StatementEntryKind;
  id: string;
  date: string;
  reference: string;
  description: string;
  charged: number;
  paid: number;
  /** Written off (forgiven lines only). */
  forgiven: number;
  /** What the customer owed after this line. */
  balance: number;
}

export interface CustomerStatement {
  openingBalance: number;
  entries: StatementEntry[];
  closingBalance: number;
  totals: { charged: number; paid: number; forgiven: number };
}

const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round = (value: number) => Math.round(value * 100) / 100;
const time = (iso: string) => new Date(iso).getTime() || 0;

/** Local-day bounds, inclusive, for `yyyy-MM-dd` strings. */
function dayBounds(from?: string | null, to?: string | null) {
  const parse = (d: string, end: boolean) => {
    const [y, m, day] = d.split('-').map(Number);
    return end ? new Date(y, m - 1, day, 23, 59, 59, 999).getTime() : new Date(y, m - 1, day).getTime();
  };
  return { start: from ? parse(from, false) : -Infinity, end: to ? parse(to, true) : Infinity };
}

export function buildCustomerStatement({
  sales,
  payments,
  from,
  to,
}: {
  sales: StatementSaleInput[];
  payments: StatementPaymentInput[];
  /** Optional period, as local `yyyy-MM-dd` days (inclusive). */
  from?: string | null;
  to?: string | null;
}): CustomerStatement {
  type Draft = Omit<StatementEntry, 'balance'> & { change: number; order: number };
  const drafts: Draft[] = [];

  const paidTowards = new Map<string, number>();
  for (const p of payments) {
    if (p.saleId) paidTowards.set(p.saleId, (paidTowards.get(p.saleId) ?? 0) + num(p.amount));
  }

  for (const sale of sales) {
    const total = num(sale.total);
    const paidAtSale = num(sale.paidAtSale);
    // Paying more than the total (a tip, rounding up) counts as the charge.
    const charged = Math.max(total, paidAtSale);
    const owedAtSale = round(Math.max(0, total - paidAtSale));
    drafts.push({
      kind: 'sale',
      id: sale.id,
      date: sale.created_at,
      reference: sale.reference,
      description: sale.description,
      charged: round(charged),
      paid: round(paidAtSale),
      forgiven: 0,
      change: owedAtSale,
      order: 0,
    });
    if (sale.forgiven) {
      const recorded = sale.forgivenAmount == null ? null : num(sale.forgivenAmount);
      const amount = round(
        recorded != null ? recorded : Math.max(0, owedAtSale - (paidTowards.get(sale.id) ?? 0)),
      );
      if (amount > 0) {
        drafts.push({
          kind: 'forgiven',
          id: `${sale.id}:forgiven`,
          // Older records don't say when; those sit just after the sale.
          date: sale.forgivenAt ?? sale.created_at,
          reference: sale.reference,
          description: `Debt forgiven on sale ${sale.reference}`,
          charged: 0,
          paid: 0,
          forgiven: amount,
          change: -amount,
          order: 2,
        });
      }
    }
  }

  for (const p of payments) {
    const amount = round(num(p.amount));
    drafts.push({
      kind: 'payment',
      id: p.id,
      date: p.created_at,
      reference: p.reference,
      description: p.saleReference ? `Payment for sale ${p.saleReference}` : 'Payment towards balance',
      charged: 0,
      paid: amount,
      forgiven: 0,
      change: -amount,
      order: 1,
    });
  }

  drafts.sort((a, b) => time(a.date) - time(b.date) || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const { start, end } = dayBounds(from, to);
  let balance = 0;
  let openingBalance = 0;
  const entries: StatementEntry[] = [];
  const totals = { charged: 0, paid: 0, forgiven: 0 };
  for (const d of drafts) {
    balance = round(Math.max(0, balance + d.change));
    const t = time(d.date);
    if (t < start) {
      openingBalance = balance;
      continue;
    }
    if (t > end) continue;
    const { change: _change, order: _order, ...entry } = d;
    entries.push({ ...entry, balance });
    totals.charged = round(totals.charged + d.charged);
    totals.paid = round(totals.paid + d.paid);
    totals.forgiven = round(totals.forgiven + d.forgiven);
  }
  const closingBalance = entries.length ? entries[entries.length - 1].balance : openingBalance;
  return { openingBalance, entries, closingBalance, totals };
}
