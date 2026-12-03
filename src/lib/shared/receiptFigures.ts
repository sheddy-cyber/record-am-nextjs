/**
 * Every figure a receipt shows, worked out in one place: the receipt itself,
 * and the payment method on the Sales list cards, read money the same way.
 *
 * How the records hold money (and why a receipt can't read them directly):
 * - A sale's `amount_paid` is what was paid at the counter. Debt payments
 *   never add to it.
 * - A sale's `amount_owed` is today's balance: debt payments bring it down.
 * - A debt's `original_amount` is the whole sale total, and its
 *   `amount_paid` is everything paid so far, counter payment included.
 * - Paying a debt by a different method used to switch the sale's
 *   `payment_method` to 'mixed' without any cash/transfer split. A 'mixed'
 *   sale with no split recorded is one of those, not a real split payment.
 *
 * A receipt is a record of a moment: a sale receipt shows the sale as it was
 * made, and a payment receipt shows the balance as it stood at that payment.
 *
 * Kept free of app imports so it can be unit tested with plain Node.
 */

// ─── Payments on a debt ─────────────────────────────────────────────────────

export interface PaymentLine {
  id: string;
  amount: number;
  created_at: string;
}

export interface PaymentSnapshot {
  /** 1 for the first payment on this debt, 2 for the second… */
  paymentNumber: number;
  paidNow: number;
  /** Owed just before this payment. */
  owedBefore: number;
  /** Owed just after this payment (never below 0). */
  owedAfter: number;
  /** Paid towards the whole amount by then: at the counter plus every payment up to this one. */
  paidSoFar: number;
}

const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round = (value: number) => Math.round(value * 100) / 100;
const CENT = 0.005;

/** Oldest first; payments made at the same moment fall back to their id. */
export function sortPayments<T extends PaymentLine>(payments: T[]): T[] {
  return [...payments].sort((a, b) => {
    const ta = new Date(a.created_at).getTime() || 0;
    const tb = new Date(b.created_at).getTime() || 0;
    return ta - tb || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
}

export function paymentSnapshot({
  payments,
  paymentId,
  total,
  paidAtStart,
}: {
  /** Every payment on this debt (any order). Must include this one. */
  payments: PaymentLine[];
  paymentId: string;
  /** What the sale came to (for a debt with no sale, the debt's own amount). */
  total: number;
  /** Paid before any debt payment: at the counter when the sale was made. */
  paidAtStart: number;
}): PaymentSnapshot | null {
  const ordered = sortPayments(payments);
  const index = ordered.findIndex((p) => p.id === paymentId);
  if (index < 0) return null;

  const earlier = ordered.slice(0, index).reduce((sum, p) => sum + num(p.amount), 0);
  const paidNow = num(ordered[index].amount);
  const atStart = Math.max(0, num(paidAtStart));
  const owedAtStart = Math.max(0, num(total) - atStart);
  const owedBefore = round(Math.max(0, owedAtStart - earlier));
  const owedAfter = round(Math.max(0, owedBefore - paidNow));

  return {
    paymentNumber: index + 1,
    paidNow: round(paidNow),
    owedBefore,
    owedAfter,
    paidSoFar: round(atStart + earlier + paidNow),
  };
}

/** A payment receipt's own number, so it never repeats the sale's. Stable for a given payment. */
export function paymentReceiptNumber(paymentId: string): string {
  const compact = String(paymentId).replace(/[^a-zA-Z0-9]/g, '');
  return `PAY-${compact.slice(0, 8).toUpperCase()}`;
}

// ─── How it was paid ────────────────────────────────────────────────────────

export interface ReceiptAmountLine {
  label: string;
  amount: number;
}

export interface ReceiptMethod {
  /** e.g. "Cash", "Bank transfer · GTBank", "Split payment". */
  label: string;
  /** Filled only when the money came in more than one way. */
  parts: ReceiptAmountLine[];
}

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  transfer: 'Bank transfer',
  pos: 'POS',
  mobile_money: 'Mobile money',
  mixed: 'Split payment',
  other: 'Other',
};

export function methodLabel(method?: string | null): string {
  const key = String(method || 'cash');
  return METHOD_LABELS[key] ?? key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** A cash/transfer split as recorded on the row itself or in its note. */
export interface RecordedSplit {
  cash?: number | null;
  transfer?: number | null;
}

export interface PaidRow {
  payment_method?: string | null;
  bank_name?: string | null;
  cash_amount?: number | null;
  transfer_amount?: number | null;
}

/**
 * How `amount` was paid, or null when nothing was paid. `noteSplit` is the
 * split read from the row's note (older records kept it there).
 */
export function receiptMethod(row: PaidRow, amount: number, noteSplit?: RecordedSplit | null): ReceiptMethod | null {
  if (!(num(amount) > CENT)) return null;
  const bank = typeof row.bank_name === 'string' && row.bank_name.trim() ? row.bank_name.trim() : '';
  const method = row.payment_method || 'cash';

  if (method === 'mixed') {
    const cashRaw = row.cash_amount ?? noteSplit?.cash ?? null;
    const transferRaw = row.transfer_amount ?? noteSplit?.transfer ?? null;
    if (cashRaw == null && transferRaw == null) {
      // No split was ever recorded: a single payment whose method was later
      // overwritten. A bank name means it went into an account.
      return { label: bank ? `Bank transfer · ${bank}` : 'Cash', parts: [] };
    }
    const cash = cashRaw != null ? num(cashRaw) : Math.max(0, num(amount) - num(transferRaw));
    const transfer = transferRaw != null ? num(transferRaw) : Math.max(0, num(amount) - cash);
    const parts = [
      { label: 'Cash', amount: round(cash) },
      { label: bank ? `Transfer · ${bank}` : 'Transfer', amount: round(transfer) },
    ].filter((p) => p.amount > CENT);
    if (parts.length === 1) {
      return { label: parts[0].label === 'Cash' ? 'Cash' : bank ? `Bank transfer · ${bank}` : 'Bank transfer', parts: [] };
    }
    return { label: 'Split payment', parts };
  }

  const label = methodLabel(method);
  const takesBank = method === 'transfer' || method === 'pos';
  return { label: takesBank && bank ? `${label} · ${bank}` : label, parts: [] };
}

// ─── The receipt ────────────────────────────────────────────────────────────

export type ReceiptStatus = 'paid' | 'part_paid' | 'credit' | 'forgiven' | 'payment' | 'settled';

const STATUS_LABELS: Record<ReceiptStatus, string> = {
  paid: 'Paid in full',
  part_paid: 'Part paid',
  credit: 'On credit',
  forgiven: 'Debt forgiven',
  payment: 'Debt payment',
  settled: 'Debt settled',
};

export interface ReceiptFigures {
  kind: 'sale' | 'payment';
  status: ReceiptStatus;
  statusLabel: string;
  subtotal: number;
  discount: number;
  tax: number;
  /** The sale's own total. */
  listedTotal: number;
  /** What the receipt charges: the total, or what was paid when more than the total was paid. */
  total: number;
  /** More than the total was paid, so the item lines are scaled up to match. */
  overpaid: boolean;
  /** Sale: paid at the counter. Payment: this payment. */
  paid: number;
  /** Sale: left owing when the sale was made. Payment: left owing after this payment. */
  owed: number;
  forgiven: boolean;
  /** How much was written off, when recorded. */
  forgivenAmount: number | null;
  /** How `paid` was paid; null when nothing was paid. */
  method: ReceiptMethod | null;
  /** Payment receipts only. */
  payment?: {
    /** 1 for the first payment on the debt; null when the other payments couldn't be read. */
    number: number | null;
    owedBefore: number;
    paidSoFar: number;
    /** The sale this payment was for, or the debt's amount when it had no sale. */
    saleTotal: number;
    hasSale: boolean;
  };
}

export interface ReceiptSaleRow extends PaidRow {
  total_amount?: number | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  tax_amount?: number | null;
  amount_paid?: number | null;
  amount_owed?: number | null;
  payment_status?: string | null;
}

export interface ReceiptDebtRow {
  original_amount?: number | null;
  amount_paid?: number | null;
  balance?: number | null;
}

/**
 * What was paid at the counter when the sale was made.
 *
 * Normally the sale's own `amount_paid`. Some older records added debt
 * payments onto it; when the debt and its payments are known and the sale's
 * figure is more than the debt's paid total less those payments, the debt's
 * figure is used. A fully paid sale saved with no amount at all (very old
 * records) counts as paid in full.
 */
export function paidAtCounter(sale: ReceiptSaleRow, debt?: ReceiptDebtRow | null, payments?: PaymentLine[] | null): number {
  const total = num(sale.total_amount);
  const recorded = Math.max(0, num(sale.amount_paid));
  if (debt && payments) {
    const fromDebt = num(debt.amount_paid) - payments.reduce((sum, p) => sum + num(p.amount), 0);
    if (fromDebt > -CENT && recorded > fromDebt + CENT) return round(Math.max(0, fromDebt));
  }
  if (recorded <= CENT && num(sale.amount_owed) <= CENT && !debt && sale.payment_status === 'paid') return round(total);
  return round(recorded);
}

function totalsOf(sale: ReceiptSaleRow) {
  const listedTotal = round(num(sale.total_amount));
  const discount = round(Math.max(0, num(sale.discount_amount)));
  const subtotalRaw = num(sale.subtotal);
  return {
    listedTotal,
    discount,
    tax: round(Math.max(0, num(sale.tax_amount))),
    subtotal: round(subtotalRaw > CENT ? subtotalRaw : listedTotal + discount),
  };
}

/** A sale's receipt, as the sale was made. */
export function saleReceiptFigures({
  sale,
  debt,
  payments,
  forgiven,
  noteSplit,
}: {
  sale: ReceiptSaleRow;
  /** The sale's debt, if it left one. */
  debt?: ReceiptDebtRow | null;
  /** Every payment made on that debt, when known. */
  payments?: PaymentLine[] | null;
  /** Set when the debt was later forgiven, with the amount if recorded. */
  forgiven?: { amount: number | null } | null;
  noteSplit?: RecordedSplit | null;
}): ReceiptFigures {
  const { listedTotal, discount, tax, subtotal } = totalsOf(sale);
  const paid = paidAtCounter(sale, debt, payments);
  const overpaid = paid > listedTotal + CENT;
  const owed = round(Math.max(0, listedTotal - paid));
  const isForgiven = Boolean(forgiven) || sale.payment_status === 'forgiven';
  const status: ReceiptStatus = isForgiven
    ? 'forgiven'
    : owed <= CENT
    ? 'paid'
    : paid > CENT
    ? 'part_paid'
    : 'credit';

  return {
    kind: 'sale',
    status,
    statusLabel: STATUS_LABELS[status],
    subtotal,
    discount,
    tax,
    listedTotal,
    total: overpaid ? paid : listedTotal,
    overpaid,
    paid,
    owed,
    forgiven: isForgiven,
    forgivenAmount: isForgiven && forgiven?.amount != null ? round(num(forgiven.amount)) : null,
    method: receiptMethod(sale, paid, noteSplit),
  };
}

/** A debt payment's receipt, as things stood at that payment. */
export function paymentReceiptFigures({
  payment,
  payments,
  sale,
  debt,
  paymentNoteSplit,
}: {
  payment: PaymentLine & PaidRow;
  /** Every payment on the debt, or null when they couldn't be read. */
  payments: PaymentLine[] | null;
  /** The sale the debt came from, if any. */
  sale?: ReceiptSaleRow | null;
  debt: ReceiptDebtRow;
  paymentNoteSplit?: RecordedSplit | null;
}): ReceiptFigures {
  const known = payments && payments.length > 0 ? payments : null;
  // Make sure this payment is in the list it is placed against.
  const list = known
    ? known.some((p) => p.id === payment.id)
      ? known
      : [...known, payment]
    : [payment];

  const totals = sale ? totalsOf(sale) : null;
  const saleTotal = round(totals ? totals.listedTotal : num(debt.original_amount));
  const atStart = sale
    ? paidAtCounter(sale, debt, known)
    : round(Math.max(0, num(debt.amount_paid) - list.reduce((sum, p) => sum + num(p.amount), 0)));

  const snap = paymentSnapshot({ payments: list, paymentId: payment.id, total: saleTotal, paidAtStart: atStart })!;
  const status: ReceiptStatus = snap.owedAfter <= CENT ? 'settled' : 'payment';

  return {
    kind: 'payment',
    status,
    statusLabel: STATUS_LABELS[status],
    subtotal: totals?.subtotal ?? saleTotal,
    discount: totals?.discount ?? 0,
    tax: totals?.tax ?? 0,
    listedTotal: saleTotal,
    total: saleTotal,
    overpaid: false,
    paid: snap.paidNow,
    owed: snap.owedAfter,
    forgiven: false,
    forgivenAmount: null,
    method: receiptMethod(payment, snap.paidNow, paymentNoteSplit),
    payment: {
      number: known ? snap.paymentNumber : null,
      owedBefore: snap.owedBefore,
      paidSoFar: snap.paidSoFar,
      saleTotal,
      hasSale: Boolean(sale),
    },
  };
}

/** One receipt for several sales: each sale's figures added together. */
export function mergedReceiptFigures(parts: ReceiptFigures[]): ReceiptFigures {
  const sum = (pick: (f: ReceiptFigures) => number) => round(parts.reduce((s, f) => s + pick(f), 0));
  const listedTotal = sum((f) => f.listedTotal);
  const total = sum((f) => f.total);
  const paid = sum((f) => f.paid);
  const owed = sum((f) => f.owed);
  const discount = sum((f) => f.discount);
  const forgivenParts = parts.filter((f) => f.forgiven);

  // Money in, grouped by how it came in.
  const byWay = new Map<string, number>();
  for (const f of parts) {
    if (!f.method) continue;
    const lines = f.method.parts.length > 0 ? f.method.parts : [{ label: f.method.label, amount: f.paid }];
    for (const line of lines) byWay.set(line.label, round((byWay.get(line.label) ?? 0) + line.amount));
  }
  const ways = [...byWay.entries()].map(([label, amount]) => ({ label, amount })).filter((w) => w.amount > CENT);
  const method: ReceiptMethod | null =
    ways.length === 0 ? null : ways.length === 1 ? { label: ways[0].label, parts: [] } : { label: 'Several ways', parts: ways };

  const status: ReceiptStatus =
    forgivenParts.length > 0 && forgivenParts.length === parts.length
      ? 'forgiven'
      : owed <= CENT
      ? 'paid'
      : paid > CENT
      ? 'part_paid'
      : 'credit';

  return {
    kind: 'sale',
    status,
    statusLabel: STATUS_LABELS[status],
    subtotal: sum((f) => f.subtotal),
    discount,
    tax: sum((f) => f.tax),
    listedTotal,
    total,
    overpaid: parts.some((f) => f.overpaid),
    paid,
    owed,
    forgiven: forgivenParts.length > 0,
    forgivenAmount: forgivenParts.some((f) => f.forgivenAmount != null) ? sum((f) => f.forgivenAmount ?? 0) : null,
    method,
  };
}

// ─── Item lines ─────────────────────────────────────────────────────────────

export interface ReceiptItemRow {
  id?: string;
  product_id?: string | null;
  product_name?: string | null;
  product?: { name?: string | null } | null;
  quantity?: number | null;
  unit_price?: number | null;
  total_price?: number | null;
  discount_amount?: number | null;
}

export interface ReceiptItemLine {
  key: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Shown as "less ₦X"; left out when the lines are scaled to an overpayment. */
  discount: number;
}

/**
 * The item lines. When more than the total was paid, the lines are scaled up
 * so they add up to what was charged (the last line takes any rounding).
 */
export function receiptItemLines(items: ReceiptItemRow[] | null | undefined, figures: ReceiptFigures): ReceiptItemLine[] {
  const rows = items ?? [];
  const base = rows.reduce((sum, it) => sum + num(it.total_price), 0) || figures.listedTotal || 1;
  let remaining = figures.total;
  return rows.map((item, index) => {
    const quantity = num(item.quantity) || 1;
    let lineTotal = round(num(item.total_price));
    let unitPrice = round(num(item.unit_price) || lineTotal / quantity);
    if (figures.overpaid) {
      if (index === rows.length - 1) lineTotal = round(remaining);
      else {
        lineTotal = round((num(item.total_price) / base) * figures.total);
        remaining = round(remaining - lineTotal);
      }
      unitPrice = round(lineTotal / quantity);
    }
    return {
      key: item.id ?? `${item.product_id ?? 'item'}-${index}`,
      name: item.product?.name || item.product_name || 'Item',
      quantity: num(item.quantity),
      unitPrice,
      lineTotal,
      discount: figures.overpaid ? 0 : round(Math.max(0, num(item.discount_amount))),
    };
  });
}
