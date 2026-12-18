// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: from what was said to records
//
// Takes the commands read from a sentence (facts that were said) and works
// out everything else the way the manual forms do:
//   sale   total = price × quantity (list price unless said) − discount;
//          paid + owed = total ("owes 1000" → paid = total − 1000);
//   stock  cost = said, or the line amount ÷ quantity, or the list cost;
//          supplier paid + owed = purchase total;
//   debts  "cleared" → all they owe, "half" → half of it, oldest debt first.
// When a value is truly missing or could mean two things, ONE short question
// is returned that names what was understood ("How many HP Chargers did
// Wellington buy?"). Odd-looking figures become warnings on the card.
// No runtime imports outside the engine and the sale-unit table.
// ============================================================

import { getSaleUnitOptions } from '@/lib/shared/saleUnits';
import type { Command, CommandItem } from './command';
import { EXPENSE_LABELS, UNIT_WORDS } from './lexicon';
import { nameWords, pickPerson, pickProduct, productCandidates, wordSim, type EnginePerson, type EngineProduct } from './match';
import { money, normalizeText, round2, titleCase } from './text';
import type {
  DebtDraft,
  DraftAccount,
  DraftPerson,
  EngineAccount,
  ExpenseDraft,
  Origin,
  PaymentDraft,
  SaleDraft,
  SaleLine,
  Slot,
  StockDraft,
  StockLine,
  VoiceDraft,
  VoicePayMethod,
  VoiceQuestion,
  VoiceQuestionOption,
} from './types';

export interface OpenDebt {
  id: string;
  customerId?: string;
  customerName: string;
  balance: number;
  createdAt: string;
}

export interface BuildContext {
  today: string;
  products: EngineProduct[];
  customers: EnginePerson[];
  suppliers: EnginePerson[];
  openDebts: OpenDebt[];
  aliases?: Record<string, string>;
  /** Bank accounts and POS terminals (Settings → Payment accounts). */
  accounts?: EngineAccount[];
}

export type BuildResult =
  | { status: 'ready'; drafts: VoiceDraft[] }
  | { status: 'ask'; question: VoiceQuestion; drafts: VoiceDraft[] }
  | { status: 'unsupported'; message: string; drafts: VoiceDraft[] };

class Ask extends Error {
  question: VoiceQuestion;
  constructor(text: string, slot: Slot, options?: VoiceQuestionOption[]) {
    super(text);
    this.question = options?.length ? { text, slot, options } : { text, slot };
  }
}

const plural = (n: number, word: string) => (n === 1 ? word : /(s|x|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`);
const unitLabel = (unit: string, n: number) => plural(n, unit);
const listOf = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`);
const near = (a: number, b: number, share: number) => b > 0 && Math.abs(a - b) <= b * share;

// ─── Units ──────────────────────────────────────────────────────────────────

/** Units that are the same kind of count (cartons, boxes, crates, cases). */
const canonUnit = (u: string | null | undefined) => (u ? UNIT_WORDS[normalizeText(u)] ?? normalizeText(u).replace(/s$/, '') : '');
/** One single item, however it is packed: a piece, a bottle and a tin are all "one". */
const SINGLE = new Set(['piece', 'bottle', 'tin']);
const sameUnit = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && (canonUnit(a) === canonUnit(b) || (SINGLE.has(canonUnit(a)) && SINGLE.has(canonUnit(b))));
/** "Oraimo Chargers" → "Oraimo Charger": a new product is named for one of it. */
const singularName = (name: string) => name.replace(/([a-z]{3,}[^s])s$/i, '$1');

/**
 * The smaller unit a bundle sells in: dozens break into pieces, kg into g,
 * litres into ml. Cartons, bags and packs of different sizes can only be
 * sold whole by voice (the form asks for the bundle size).
 */
function childUnit(spoken: string, baseUnit: string) {
  const options = getSaleUnitOptions({ unit: baseUnit });
  const said = canonUnit(spoken);
  const child = options.find((o, i) => i > 0 && (canonUnit(o.value) === said || (o.value === 'piece' && ['piece', 'tin', 'bottle'].includes(said))));
  return child && child.stockFactor !== 1 ? child : null;
}

// ─── Finding products and people ────────────────────────────────────────────

/** Products whose names come close to what was said (for "did you mean…"). */
function looseProducts(said: string, products: EngineProduct[]): EngineProduct[] {
  const words = nameWords(said);
  if (!words.length) return [];
  return products
    .map((p) => {
      const pw = nameWords(p.name);
      const score = Math.max(0, ...words.map((w) => Math.max(0, ...pw.map((x) => wordSim(w, x)))));
      return { p, score };
    })
    .filter((x) => x.score >= 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.p);
}

function resolveProduct(it: CommandItem, slot: Slot, ctx: BuildContext, forStock: boolean): { product: EngineProduct | null } {
  if (it.productId) {
    const known = ctx.products.find((p) => p.id === it.productId);
    if (known) return { product: known };
  }
  if (forStock && it.isNew) return { product: null };
  const said = it.name.trim();
  if (!said) throw new Ask(forStock ? 'What goods came in?' : 'What did you sell?', { ...slot, field: 'product' });
  const pick = pickProduct(productCandidates(said, ctx.products, ctx.aliases));
  if (pick.clear) return { product: pick.clear };
  const opts = (list: EngineProduct[]) => list.map((p) => ({ label: p.name, value: p.id }));
  const newOption = { label: `New product: ${titleCase(said)}`, value: 'new' };
  if (pick.options.length) {
    throw new Ask(`Which ${said.toLowerCase()}: ${listOf(pick.options.map((p) => p.name))}?`, { ...slot, field: 'product' }, forStock ? [...opts(pick.options), newOption] : opts(pick.options));
  }
  const loose = looseProducts(said, ctx.products);
  if (!forStock) {
    if (loose.length) {
      throw new Ask(`I couldn't find "${said}" in your products. Did you mean ${listOf(loose.map((p) => p.name))}?`, { ...slot, field: 'product' }, opts(loose));
    }
    throw new Ask(`"${titleCase(said)}" is not in your products. Which product did you sell?`, { ...slot, field: 'product' });
  }
  if (loose.length) {
    throw new Ask(`Is "${said}" ${listOf(loose.map((p) => p.name))}, or a new product?`, { ...slot, field: 'product' }, [...opts(loose), newOption]);
  }
  return { product: null };
}

/** A customer said by name: existing (clear), one of several (asked), or new. */
function resolveCustomer(c: Command, ci: number, ctx: BuildContext): DraftPerson {
  const said = c.person!.trim();
  if (c.personId) {
    const known = ctx.customers.find((p) => p.id === c.personId);
    if (known) return { id: known.id, name: known.name, isNew: false };
  }
  if (c.personNew) return { name: titleCase(said), isNew: true };
  const pick = pickPerson(said, ctx.customers);
  if (pick.clear) return { id: pick.clear.id, name: pick.clear.name, isNew: false };
  if (pick.options.length) {
    const opts = [...pick.options.map((p) => ({ label: p.name, value: p.id })), { label: `New customer: ${titleCase(said)}`, value: 'new' }];
    throw new Ask(`Which ${titleCase(said)}: ${listOf(pick.options.map((p) => p.name))}?`, { field: 'person', cmd: ci }, opts);
  }
  return { name: titleCase(said), isNew: true };
}

function debtsOf(person: DraftPerson, ctx: BuildContext) {
  return ctx.openDebts
    .filter((d) => d.balance > 0 && ((person.id && d.customerId === person.id) || normalizeText(d.customerName) === normalizeText(person.name)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// ─── Payment ────────────────────────────────────────────────────────────────

interface Settled {
  paid: number;
  owed: number;
  paidFrom: Origin;
  owedFrom: Origin;
  /** Total implied by what was paid and owed, when no price was said. */
  impliedTotal?: number;
  /** More was paid than the price: what was paid is the sale (there is no change). */
  over?: boolean;
}

/**
 * Paid and owed for an amount due: says what was said, works out the other.
 * `priceSaid` is false when the total came from the product list (then a
 * different paid + owed is taken as the agreed price, within reason).
 */
function settle(c: Command, ci: number, total: number, priceSaid: boolean, what: string, canImply: boolean): Settled {
  const accepted = new Set(c.accepted ?? []);
  let paid = c.paid;
  if (paid === null && c.method === 'mixed' && c.cashPart !== null && c.transferPart !== null && c.owed === null && !c.credit) {
    paid = round2(c.cashPart + c.transferPart);
  }
  if (paid !== null && c.owed !== null) {
    const sum = round2(paid + c.owed);
    if (Math.abs(sum - total) > 0.5 && !accepted.has('paid_owed')) {
      if (!priceSaid && canImply && sum >= total * 0.5 && sum <= total * 1.5) {
        return { paid, owed: c.owed, paidFrom: 'said', owedFrom: 'said', impliedTotal: sum };
      }
      throw new Ask(
        `Paid ${money(paid)} and owing ${money(c.owed)} make ${money(sum)}, but ${what} comes to ${money(total)}. What was the total?`,
        { field: 'total', cmd: ci },
        [
          { label: money(sum), value: String(sum) },
          { label: money(total), value: String(total) },
        ],
      );
    }
    return { paid, owed: c.owed, paidFrom: 'said', owedFrom: 'said' };
  }
  if (c.owed !== null) {
    if (c.owed > total + 0.5) {
      throw new Ask(`${money(c.owed)} owing is more than the ${money(total)} for ${what}. How much is owed on it?`, { field: 'owed', cmd: ci });
    }
    return { paid: round2(total - c.owed), owed: c.owed, paidFrom: 'worked_out', owedFrom: 'said' };
  }
  if (paid !== null) {
    if (paid > total + 0.5) {
      if (!canImply) {
        throw new Ask(`${money(paid)} is more than the ${money(total)} for ${what}. What was the total?`, { field: 'total', cmd: ci });
      }
      // More paid than the price: what was paid is the sale, as the sale form saves "Extra paid".
      return { paid, owed: 0, paidFrom: 'said', owedFrom: 'worked_out', impliedTotal: paid, over: true };
    }
    return { paid, owed: round2(total - paid), paidFrom: 'said', owedFrom: 'worked_out' };
  }
  if (c.paidFraction !== null) {
    const p = round2(total * c.paidFraction);
    return { paid: p, owed: round2(total - p), paidFrom: 'worked_out', owedFrom: 'worked_out' };
  }
  if (c.credit) return { paid: 0, owed: total, paidFrom: 'said', owedFrom: 'worked_out' };
  return { paid: total, owed: 0, paidFrom: c.paidInFull ? 'said' : 'assumed', owedFrom: 'worked_out' };
}

/** Cash and transfer parts of a split payment. */
function split(c: Command, ci: number, paid: number): { cash?: number; transfer?: number } {
  if (c.method !== 'mixed') return {};
  const cash = c.cashPart;
  const transfer = c.transferPart;
  const ask = () => new Ask(`How much of the ${money(paid)} was cash and how much was transfer?`, { field: 'split', cmd: ci });
  if (cash !== null && transfer !== null) {
    if (Math.abs(cash + transfer - paid) > 0.5) throw ask();
    return { cash, transfer };
  }
  if (cash !== null) {
    if (cash > paid + 0.5) throw ask();
    return { cash, transfer: round2(paid - cash) };
  }
  if (transfer !== null) {
    if (transfer > paid + 0.5) throw ask();
    return { cash: round2(paid - transfer), transfer };
  }
  throw ask();
}

function method(c: Command, paid: number): { paymentMethod: VoicePayMethod; paymentAssumed: boolean } {
  if (c.method) return { paymentMethod: c.method, paymentAssumed: false };
  return { paymentMethod: 'cash', paymentAssumed: paid > 0 };
}

/** Whether an account takes this kind of payment (the forms list only those). */
export const accountTakes = (a: { channel: EngineAccount['channel'] }, m: VoicePayMethod) =>
  m === 'pos' ? a.channel === 'pos' || a.channel === 'both' : m === 'transfer' || m === 'mixed' ? a.channel === 'transfer' || a.channel === 'both' : false;

/**
 * The account a transfer or POS payment went into, when one was named
 * ("transfer to Opay"). None named: left empty, as on the form, and not asked.
 * Named but unclear, or set up for the other kind of payment: left empty with
 * a check to pick it on the card.
 */
function payAccount(c: Command, m: VoicePayMethod, paid: number, ctx: BuildContext, warnings: string[]): DraftAccount | null {
  if (paid <= 0 || !accountTakes({ channel: 'both' }, m) || (!c.account && !c.accountId)) return null;
  const terminal = m === 'pos';
  const found = c.accountId ? (ctx.accounts ?? []).find((a) => a.id === c.accountId) : undefined;
  if (found && accountTakes(found, m)) return { id: found.id, name: found.name, channel: found.channel };
  if (found) {
    warnings.push(terminal ? `${found.name} is set up for transfers, not POS. Pick the POS terminal it went into.` : `${found.name} is set up as a POS terminal, not for transfers. Pick the account the transfer went into.`);
  } else if (c.accountId) {
    warnings.push(`The ${terminal ? 'POS terminal' : 'account'} said is no longer in your list. Pick the one it went into.`);
  } else {
    warnings.push(`"${titleCase(c.account ?? '')}" fits more than one of your ${terminal ? 'POS terminals' : 'accounts'}. Pick the one it went into.`);
  }
  return null;
}

// ─── Sale ───────────────────────────────────────────────────────────────────

function saleDraft(c: Command, ci: number, ctx: BuildContext): SaleDraft {
  const who = c.person ? titleCase(c.person) : null;
  if (!c.items.length) throw new Ask(who ? `What did ${who} buy?` : 'What did you sell?', { field: 'items', cmd: ci });
  const notes: string[] = [];
  const warnings: string[] = [];
  const issues: string[] = [];
  const accepted = new Set(c.accepted ?? []);

  // Resolve every product first, so a question about one comes before any arithmetic.
  const products = c.items.map((it, ii) => resolveProduct(it, { field: 'product', cmd: ci, item: ii }, ctx, false).product!);

  let qtyAssumed = false;
  const lines: SaleLine[] = c.items.map((it, ii) => {
    const p = products[ii];
    const options = getSaleUnitOptions({ unit: p.unit });
    let opt = options[0];
    if (it.quantity !== null && !(it.quantity > 0)) {
      throw new Ask(`How many ${p.name} did ${who ?? 'you sell'}${who ? ' buy' : ''}?`, { field: 'quantity', cmd: ci, item: ii });
    }
    const quantity = it.quantity ?? 1;
    if (it.quantity === null) qtyAssumed = true;
    if (it.unit && !sameUnit(it.unit, p.unit)) {
      const child = childUnit(it.unit, p.unit);
      if (!child) {
        throw new Ask(`${p.name} is counted in ${plural(2, p.unit)}. How many ${plural(2, p.unit)} did ${who ?? 'you'} ${who ? 'buy' : 'sell'}?`, { field: 'quantity', cmd: ci, item: ii });
      }
      opt = child;
    }
    const listPrice = round2(p.sellingPrice * opt.stockFactor);
    let unitPrice: number;
    let priceFrom: Origin;
    if (it.unitPrice !== null) {
      unitPrice = it.unitPrice;
      priceFrom = 'said';
    } else if (it.lineTotal !== null) {
      let basis = it.priceBasis;
      if (!basis) {
        if (quantity === 1) basis = 'line';
        else if (near(it.lineTotal / quantity, listPrice, 0.35) && !near(it.lineTotal, listPrice, 0.35)) basis = 'line';
        else if (near(it.lineTotal, listPrice, 0.35) && !near(it.lineTotal / quantity, listPrice, 0.35)) basis = 'each';
        else {
          throw new Ask(`Is ${money(it.lineTotal)} for each ${p.name} or for all ${quantity}?`, { field: 'price_basis', cmd: ci, item: ii }, [
            { label: `Each (${money(it.lineTotal * quantity)} in all)`, value: 'each' },
            { label: `All ${quantity} (${money(it.lineTotal / quantity)} each)`, value: 'line' },
          ]);
        }
      }
      unitPrice = basis === 'line' ? round2(it.lineTotal / quantity) : it.lineTotal;
      priceFrom = 'said';
    } else if (listPrice > 0) {
      unitPrice = listPrice;
      priceFrom = 'catalogue';
    } else if (c.total !== null && c.items.length === 1) {
      unitPrice = 0; // worked out from the total below
      priceFrom = 'worked_out';
    } else {
      throw new Ask(`How much did you sell the ${p.name} for?`, { field: 'price', cmd: ci, item: ii });
    }
    const stockQty = round2(quantity * opt.stockFactor);
    return {
      productId: p.id,
      name: p.name,
      quantity,
      unit: opt.value,
      unitLabel: opt.label,
      stockFactor: opt.stockFactor,
      stockQty,
      unitPrice,
      priceFrom,
      listPrice,
      lineTotal: round2(unitPrice * quantity),
      available: p.isService ? null : p.stock,
      isService: p.isService,
    };
  });

  const recalc = () => {
    for (const l of lines) l.lineTotal = lineTotalOf(l);
    return round2(lines.reduce((n, l) => n + l.lineTotal, 0));
  };
  let subtotal = recalc();
  const what = lines.length === 1 ? `the ${lines[0].quantity === 1 ? lines[0].name : `${lines[0].quantity} ${lines[0].name}`}` : 'the items';

  // A total said for the sale.
  let discount = 0;
  let discountFrom: Origin | null = null;
  const discountSaid = () => (c.discount !== null ? c.discount : c.discountPercent !== null ? round2((subtotal * c.discountPercent) / 100) : 0);
  if (c.total !== null) {
    const pricesSaid = lines.every((l) => l.priceFrom === 'said');
    if (lines.length === 1 && !pricesSaid) {
      // "3 Coke, 900 total": the price for one is worked out.
      const l = lines[0];
      l.unitPrice = round2((c.total + discountSaid()) / l.quantity);
      l.lineTotal = round2(c.total + discountSaid());
      l.priceFrom = 'worked_out';
      subtotal = recalc();
      if (l.listPrice > 0 && !near(l.unitPrice, l.listPrice, 0.001)) notes.push(`Price worked out from the total: ${money(l.unitPrice)} each.`);
    } else if (c.total < subtotal - discountSaid() - 0.5) {
      discount = round2(subtotal - c.total);
      discountFrom = 'worked_out';
      notes.push(`Discount of ${money(discount)} worked out from the total you said.`);
    } else if (c.total > subtotal - discountSaid() + 0.5) {
      if (!accepted.has('total_over')) {
        throw new Ask(`The items come to ${money(subtotal)} at ${pricesSaid ? 'the prices you said' : 'your prices'}, but you said ${money(c.total)}. What was the total?`, { field: 'total', cmd: ci }, [
          { label: money(c.total), value: `${c.total}!` },
          { label: money(subtotal), value: String(subtotal) },
        ]);
      }
      spreadTotal(lines, c.total);
      subtotal = recalc();
      notes.push(`Prices raised to match the total of ${money(c.total)}.`);
    }
  }
  if (!discountFrom && (c.discount !== null || c.discountPercent !== null)) {
    discount = discountSaid();
    discountFrom = 'said';
    if (c.discountPercent !== null) notes.push(`${c.discountPercent}% discount = ${money(discount)}.`);
  }
  if (discount > subtotal + 0.5) {
    throw new Ask(`A discount of ${money(discount)} is more than the ${money(subtotal)} sale. How much discount did you give?`, { field: 'discount', cmd: ci });
  }
  let total = round2(subtotal - discount);

  // Paid and owed.
  const priceSaid = lines.some((l) => l.priceFrom !== 'catalogue') || c.total !== null;
  const s = settle(c, ci, total, priceSaid, what, true);
  if (s.over && s.impliedTotal !== undefined) {
    // More paid than the price: the sale is what was paid, as the sale form saves it.
    // No discount, and the prices go up so the record and the receipt show what was paid.
    const dropped = discount;
    discount = 0;
    spreadTotal(lines, s.impliedTotal);
    subtotal = recalc();
    total = subtotal;
    for (let i = notes.length - 1; i >= 0; i--) if (/discount/i.test(notes[i])) notes.splice(i, 1);
    const l = lines[0];
    notes.push(
      lines.length === 1
        ? `Price taken as ${money(l.unitPrice)}${l.quantity > 1 ? ' each' : ''}: ${money(s.impliedTotal)} was paid.`
        : `Prices raised to match the ${money(s.impliedTotal)} paid.`,
    );
    if (dropped > 0) notes.push(`No discount: ${money(s.impliedTotal)} was paid, more than the price.`);
  } else if (s.impliedTotal !== undefined) {
    if (lines.length === 1) {
      const l = lines[0];
      l.unitPrice = round2((s.impliedTotal + discount) / l.quantity);
      l.lineTotal = round2(s.impliedTotal + discount);
      l.priceFrom = 'worked_out';
      subtotal = recalc();
      total = round2(subtotal - discount);
      notes.push(`Price taken as ${money(l.unitPrice)}${l.quantity > 1 ? ' each' : ''} from what was paid and owed.`);
    } else if (s.impliedTotal < total) {
      discount = round2(discount + total - s.impliedTotal);
      total = s.impliedTotal;
      notes.push(`Discount of ${money(discount)} worked out from what was paid and owed.`);
    } else {
      spreadTotal(lines, s.impliedTotal + discount);
      subtotal = recalc();
      total = round2(subtotal - discount);
      notes.push(`Prices raised to match ${money(s.impliedTotal)} paid and owed.`);
    }
  }
  const amountPaid = s.paid;
  const amountOwed = round2(Math.max(0, total - amountPaid));
  const parts = amountPaid > 0 ? split(c, ci, amountPaid) : {};
  const pay = method(c, amountPaid);
  const account = payAccount(c, pay.paymentMethod, pay.paymentMethod === 'mixed' ? parts.transfer ?? 0 : amountPaid, ctx, warnings);

  // Who bought it.
  const customer: DraftPerson | null = c.person ? resolveCustomer(c, ci, ctx) : null;
  if (amountOwed > 0 && !customer) {
    throw new Ask(`Who is owing the ${money(amountOwed)} for ${what}?`, { field: 'person', cmd: ci });
  }
  if (customer?.isNew) warnings.push(`${customer.name} is not in your customers. They will be added as a new customer.`);
  if (customer && amountOwed > 0) {
    const before = round2(debtsOf(customer, ctx).reduce((n, d) => n + d.balance, 0));
    if (before > 0) notes.push(`${customer.name} already owes ${money(before)}. They will owe ${money(before + amountOwed)} in all.`);
  }

  // Checks.
  for (const l of lines) {
    if (!l.isService && l.available !== null && l.stockQty > l.available + 1e-9) {
      issues.push(l.available <= 0 ? `${l.name} is out of stock.` : `Only ${l.available} ${unitLabel(products[lines.indexOf(l)].unit, l.available)} of ${l.name} in stock.`);
    }
    if (l.priceFrom !== 'catalogue' && l.listPrice > 0 && (l.unitPrice >= l.listPrice * 3 || l.unitPrice <= l.listPrice / 3)) {
      warnings.push(`${money(l.unitPrice)} for ${l.unit === 'piece' || l.quantity === 1 ? 'one' : `one ${l.unit}`} ${l.name} is far from your price of ${money(l.listPrice)}.`);
    }
    if (l.quantity > 1000) warnings.push(`${l.quantity} ${l.name} is a lot. Check the quantity.`);
  }
  if (qtyAssumed) notes.push(lines.length === 1 ? 'Quantity taken as 1.' : 'Quantity taken as 1 where none was said.');
  if (lines.some((l) => l.priceFrom === 'catalogue')) notes.push('Price from your product list.');
  if (s.owedFrom === 'worked_out' && amountOwed > 0 && s.paidFrom === 'said') notes.push(`Owing worked out: ${money(total)} − ${money(amountPaid)} = ${money(amountOwed)}.`);
  if (s.paidFrom === 'worked_out' && amountPaid > 0) notes.push(`Paid worked out: ${money(total)} − ${money(amountOwed)} = ${money(amountPaid)}.`);
  if (pay.paymentAssumed) notes.push('Payment taken as cash.');
  let dueDate: string | undefined = c.dueDate ?? undefined;
  if (dueDate && amountOwed <= 0) {
    notes.push('Due date left out: the sale is fully paid.');
    dueDate = undefined;
  }
  if (dueDate && dueDate < ctx.today) warnings.push('The due date is in the past.');

  return {
    kind: 'sale',
    lines,
    customer,
    paymentMethod: pay.paymentMethod,
    paymentAssumed: pay.paymentAssumed,
    account,
    subtotal,
    discount,
    total,
    amountPaid,
    amountOwed,
    paidFrom: s.paidFrom,
    owedFrom: s.owedFrom,
    cashAmount: parts.cash,
    transferAmount: parts.transfer,
    dueDate,
    date: c.date ?? undefined,
    note: c.note ?? undefined,
    issues,
    warnings: [...warnings, ...dateWarnings(c.date, ctx.today)],
    notes,
  };
}

/** Raises line prices in proportion so they add up to a higher total (as the sale form does). */
export function spreadTotal(lines: SaleLine[], target: number) {
  const current = lines.reduce((n, l) => n + l.unitPrice * l.quantity, 0);
  let left = target;
  lines.forEach((l, i) => {
    const share = i === lines.length - 1 ? left : round2(current > 0 ? ((l.unitPrice * l.quantity) / current) * target : target / lines.length);
    left = round2(left - share);
    // Rounded as the sale form rounds it (toFixed), so the price matches what the form saves.
    l.unitPrice = Number((share / l.quantity).toFixed(2));
    // The line keeps its share to the kobo ("3 for ₦1,000" is ₦333.33 each but ₦1,000 in all).
    l.lineTotal = share;
    l.priceFrom = 'worked_out';
  });
}

/**
 * A line's total: quantity × price, unless the line already holds a total that
 * the rounded price came from (a price worked out from what was paid).
 */
export function lineTotalOf(l: { quantity: number; unitPrice: number; lineTotal?: number }): number {
  const exact = l.quantity * l.unitPrice;
  return typeof l.lineTotal === 'number' && Math.abs(l.lineTotal - exact) <= Math.abs(l.quantity) * 0.005 + 1e-6 ? round2(l.lineTotal) : round2(exact);
}

function dateWarnings(date: string | null, today: string): string[] {
  if (!date) return [];
  if (date > today) return ['That day is in the future.'];
  const days = (Date.parse(today) - Date.parse(date)) / 86400000;
  return days > 60 ? [`That was ${Math.round(days)} days ago. Check the date.`] : [];
}

// ─── Stock ──────────────────────────────────────────────────────────────────

function stockDraft(c: Command, ci: number, ctx: BuildContext): StockDraft {
  if (!c.items.length) throw new Ask('What goods came in?', { field: 'items', cmd: ci });
  const notes: string[] = [];
  const warnings: string[] = [];
  const resolved = c.items.map((it, ii) => resolveProduct(it, { field: 'product', cmd: ci, item: ii }, ctx, true).product);

  const lines: StockLine[] = c.items.map((it, ii) => {
    const p = resolved[ii];
    const name = p ? p.name : singularName(titleCase(it.name));
    if (!(it.quantity && it.quantity > 0)) {
      const unit = it.unit ? plural(2, canonUnit(it.unit)) : p ? plural(2, p.unit) : '';
      // A new item said as one word, with no unit: "How many bicycles came in?"
      const what = unit ? `${unit} of ${name}` : !p && /^[a-z]+$/i.test(name) ? plural(2, name.toLowerCase()) : name;
      throw new Ask(`How many ${what} came in?`, { field: 'quantity', cmd: ci, item: ii });
    }
    let factor = 1;
    const unit = p ? p.unit : canonUnit(it.unit) || 'piece';
    if (p && it.unit && !sameUnit(it.unit, p.unit)) {
      const child = childUnit(it.unit, p.unit);
      if (!child) {
        throw new Ask(`${p.name} is counted in ${plural(2, p.unit)}. How many ${plural(2, p.unit)} came in?`, { field: 'quantity', cmd: ci, item: ii });
      }
      factor = child.stockFactor;
    }
    const quantity = round2(it.quantity * factor);
    const listCost = p ? p.costPrice : 0;

    let unitCost: number;
    let costFrom: Origin;
    if (it.unitPrice !== null) {
      unitCost = round2(it.unitPrice / factor);
      costFrom = 'said';
    } else if (it.lineTotal !== null) {
      let basis = it.priceBasis;
      if (!basis) {
        if (it.quantity === 1) basis = 'line';
        else if (near(it.lineTotal / it.quantity, listCost * factor, 0.35) && !near(it.lineTotal, listCost * factor, 0.35)) basis = 'line';
        else if (near(it.lineTotal, listCost * factor, 0.35)) basis = 'each';
        else if (!p || listCost <= 0) basis = 'line';
        else {
          throw new Ask(`Is ${money(it.lineTotal)} for each ${name} or for all ${it.quantity}?`, { field: 'price_basis', cmd: ci, item: ii }, [
            { label: `Each (${money(it.lineTotal * it.quantity)} in all)`, value: 'each' },
            { label: `All ${it.quantity} (${money(it.lineTotal / it.quantity)} each)`, value: 'line' },
          ]);
        }
      }
      unitCost = round2((basis === 'line' ? it.lineTotal / it.quantity : it.lineTotal) / factor);
      costFrom = 'said';
    } else if (c.total !== null && c.items.length === 1) {
      unitCost = round2(c.total / quantity);
      costFrom = 'worked_out';
    } else if (p && listCost > 0) {
      unitCost = listCost;
      costFrom = 'catalogue';
    } else {
      throw new Ask(`How much did each ${name} cost you?`, { field: 'cost', cmd: ci, item: ii });
    }

    let sellingPrice: number;
    let sellingFrom: Origin;
    if (it.sellingPrice !== null) {
      sellingPrice = round2(it.sellingPrice / factor);
      sellingFrom = 'said';
    } else if (p && p.sellingPrice > 0) {
      sellingPrice = p.sellingPrice;
      sellingFrom = 'catalogue';
    } else {
      throw new Ask(`What price will you sell each ${name}?`, { field: 'selling_price', cmd: ci, item: ii });
    }
    if (!p) warnings.push(`${name} is not in your products. It will be added as a new product.`);
    if (p && costFrom !== 'catalogue' && listCost > 0 && (unitCost >= listCost * 3 || unitCost <= listCost / 3)) {
      warnings.push(`${money(unitCost)} each for ${name} is far from your usual cost of ${money(listCost)}.`);
    }
    if (sellingPrice > 0 && unitCost > sellingPrice) warnings.push(`${name} costs ${money(unitCost)} but sells for ${money(sellingPrice)}: you would sell at a loss.`);
    const costChoiceNeeded = Boolean(p && costFrom !== 'catalogue' && (p.stock ?? 0) > 0 && listCost > 0 && Math.abs(unitCost - listCost) >= 0.01);
    return {
      productId: p?.id,
      name,
      isNew: !p,
      quantity,
      unit,
      unitCost,
      costFrom,
      sellingPrice,
      sellingFrom,
      costChoiceNeeded,
      lineCost: round2(quantity * unitCost),
    };
  });

  let totalCost = round2(lines.reduce((n, l) => n + l.lineCost, 0));
  if (c.total !== null && lines.length > 1 && Math.abs(c.total - totalCost) > 0.5) {
    const unsaid = lines.findIndex((l) => l.costFrom === 'catalogue');
    if (unsaid >= 0) {
      throw new Ask(`At your usual costs the goods come to ${money(totalCost)}, but you said ${money(c.total)}. How much did each ${lines[unsaid].name} cost?`, { field: 'cost', cmd: ci, item: unsaid });
    }
    warnings.push(`The items add up to ${money(totalCost)}, not the ${money(c.total)} you said.`);
  }

  // Supplier and what was paid to them.
  let supplier: string | undefined;
  let supplierId: string | undefined;
  if (c.supplier) {
    if (c.supplierId) {
      const known = ctx.suppliers.find((s) => s.id === c.supplierId);
      supplier = known?.name ?? titleCase(c.supplier);
      supplierId = known?.id;
    } else if (c.supplierId === null && c.accepted?.includes('supplier_new')) {
      supplier = titleCase(c.supplier);
    } else {
      const pick = pickPerson(c.supplier, ctx.suppliers);
      if (pick.clear) {
        supplier = pick.clear.name;
        supplierId = pick.clear.id;
      } else if (pick.options.length) {
        throw new Ask(`Which supplier: ${listOf(pick.options.map((s) => s.name))}?`, { field: 'supplier', cmd: ci }, [
          ...pick.options.map((s) => ({ label: s.name, value: s.id })),
          { label: `New supplier: ${titleCase(c.supplier)}`, value: 'new' },
        ]);
      } else {
        supplier = titleCase(c.supplier);
        notes.push(`New supplier: ${supplier}.`);
      }
    }
  }
  const s = settle(c, ci, totalCost, true, 'the goods', false);
  if (s.owed > 0 && !supplier) {
    throw new Ask(`Which supplier do you owe the ${money(s.owed)} for these goods?`, { field: 'supplier', cmd: ci });
  }
  if (s.owed > 0) notes.push(`You will owe ${supplier} ${money(s.owed)}.`);
  if (lines.some((l) => l.costFrom === 'catalogue')) notes.push('Cost price from your product list.');
  if (lines.some((l) => l.sellingFrom === 'catalogue')) notes.push('Selling price from your product list.');
  totalCost = round2(totalCost);
  return {
    kind: 'add_stock',
    lines,
    supplier,
    supplierId,
    totalCost,
    amountPaid: s.paid,
    amountOwed: s.owed,
    paidFrom: s.paidFrom,
    date: c.date ?? undefined,
    issues: [],
    warnings: [...warnings, ...dateWarnings(c.date, ctx.today)],
    notes,
  };
}

// ─── Debts ──────────────────────────────────────────────────────────────────

function debtDraft(c: Command, ci: number, ctx: BuildContext): DebtDraft {
  if (!c.person) {
    throw new Ask(c.amount !== null ? `Who owes you the ${money(c.amount)}?` : 'Who owes you?', { field: 'person', cmd: ci });
  }
  const customer = resolveCustomer(c, ci, ctx);
  if (!(c.amount && c.amount > 0)) throw new Ask(`How much does ${customer.name} owe you?`, { field: 'amount', cmd: ci });
  const owedBefore = round2(debtsOf(customer, ctx).reduce((n, d) => n + d.balance, 0));
  const notes: string[] = [];
  const warnings: string[] = [];
  if (customer.isNew) warnings.push(`${customer.name} is not in your customers. They will be added as a new customer.`);
  if (owedBefore > 0) notes.push(`${customer.name} already owes ${money(owedBefore)}. They will owe ${money(owedBefore + c.amount)} in all.`);
  if (c.dueDate && c.dueDate < ctx.today) warnings.push('The due date is in the past.');
  return {
    kind: 'new_debt',
    customer,
    amount: c.amount,
    dueDate: c.dueDate ?? undefined,
    note: c.note ?? undefined,
    owedBefore,
    issues: [],
    warnings,
    notes,
  };
}

function paymentDraft(c: Command, ci: number, ctx: BuildContext): PaymentDraft {
  const byCustomer = new Map<string, { person: EnginePerson; balance: number }>();
  for (const d of ctx.openDebts) {
    if (d.balance <= 0) continue;
    const known = d.customerId ? ctx.customers.find((x) => x.id === d.customerId) : undefined;
    const person = known ?? { id: d.customerId ?? `name:${normalizeText(d.customerName)}`, name: d.customerName };
    const cur = byCustomer.get(person.id);
    byCustomer.set(person.id, { person, balance: round2((cur?.balance ?? 0) + d.balance) });
  }
  const debtors = [...byCustomer.values()];
  const debtorOptions = (list = debtors) =>
    list
      .slice()
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 4)
      .map((d) => ({ label: `${d.person.name} (owes ${money(d.balance)})`, value: d.person.id }));
  if (!debtors.length) throw new Unsupported('Nobody owes you money right now, so there is no debt to pay.');
  if (!c.person) {
    throw new Ask(c.amount !== null ? `Who paid the ${money(c.amount)}?` : 'Who paid?', { field: 'person', cmd: ci }, debtorOptions());
  }
  let chosen: EnginePerson | null = null;
  if (c.personId) chosen = debtors.find((d) => d.person.id === c.personId)?.person ?? null;
  if (!chosen) {
    const pick = pickPerson(c.person, debtors.map((d) => d.person));
    if (pick.clear) chosen = pick.clear;
    else if (pick.options.length) {
      throw new Ask(`Which ${titleCase(c.person)}: ${listOf(pick.options.map((p) => p.name))}?`, { field: 'person', cmd: ci }, debtorOptions(debtors.filter((d) => pick.options.includes(d.person))));
    } else {
      const known = pickPerson(c.person, ctx.customers).clear;
      throw new Ask(`${known?.name ?? titleCase(c.person)} has no open debt. Who paid?`, { field: 'person', cmd: ci }, debtorOptions());
    }
  }
  const customer: DraftPerson = { id: chosen.id.startsWith('name:') ? undefined : chosen.id, name: chosen.name, isNew: false };
  const debts = debtsOf(customer, ctx);
  const totalOwed = round2(debts.reduce((n, d) => n + d.balance, 0));

  let amount: number;
  let amountFrom: Origin;
  if (c.amount !== null && c.amount > 0) {
    amount = c.amount;
    amountFrom = 'said';
  } else if (c.method === 'mixed' && (c.cashPart ?? 0) + (c.transferPart ?? 0) > 0 && c.cashPart !== null && c.transferPart !== null) {
    amount = round2(c.cashPart + c.transferPart);
    amountFrom = 'worked_out';
  } else if (c.paidInFull) {
    amount = totalOwed;
    amountFrom = 'worked_out';
  } else if (c.paidFraction !== null) {
    amount = round2(totalOwed * c.paidFraction);
    amountFrom = 'worked_out';
  } else if (c.owed !== null && c.owed < totalOwed) {
    amount = round2(totalOwed - c.owed);
    amountFrom = 'worked_out';
  } else {
    throw new Ask(`How much did ${customer.name} pay? They owe ${money(totalOwed)}.`, { field: 'amount', cmd: ci }, [{ label: `All ${money(totalOwed)}`, value: String(totalOwed) }]);
  }
  if (amount > totalOwed + 0.5 && !(c.accepted ?? []).includes('over')) {
    throw new Ask(`${customer.name} only owes ${money(totalOwed)}, not ${money(amount)}. How much did ${customer.name} pay?`, { field: 'amount', cmd: ci }, [{ label: `All ${money(totalOwed)}`, value: String(totalOwed) }]);
  }
  const warnings: string[] = [];
  const notes: string[] = [];
  if (amountFrom === 'said' && c.owed !== null && Math.abs(totalOwed - amount - c.owed) > 0.5) {
    warnings.push(`${customer.name} owed ${money(totalOwed)}. After ${money(amount)} they will owe ${money(totalOwed - amount)}, not ${money(c.owed)}.`);
  }
  let left = Math.min(amount, totalOwed);
  const allocations = debts
    .map((d) => {
      const take = round2(Math.min(left, d.balance));
      left = round2(left - take);
      return { debtId: d.id, amount: take, balanceBefore: d.balance };
    })
    .filter((x) => x.amount > 0);
  const pay = method(c, amount);
  const parts = split(c, ci, amount);
  const account = payAccount(c, pay.paymentMethod, pay.paymentMethod === 'mixed' ? parts.transfer ?? 0 : amount, ctx, warnings);
  if (amountFrom === 'worked_out') notes.push(c.paidInFull ? `Cleared: all ${money(totalOwed)} owed.` : `Worked out from what ${customer.name} owed (${money(totalOwed)}).`);
  if (pay.paymentAssumed) notes.push('Payment taken as cash.');
  if (allocations.length > 1) notes.push('Paid against the oldest debts first.');
  const after = round2(totalOwed - amount);
  if (after > 0) notes.push(`${customer.name} will still owe ${money(after)}.`);
  if (c.date && c.date !== ctx.today) notes.push('Recorded as paid today: payments cannot be back-dated.');
  return {
    kind: 'debt_payment',
    customer,
    amount,
    amountFrom,
    paymentMethod: pay.paymentMethod,
    paymentAssumed: pay.paymentAssumed,
    account,
    cashAmount: parts.cash,
    transferAmount: parts.transfer,
    totalOwed,
    openDebts: debts.map((d) => ({ debtId: d.id, balance: d.balance })),
    allocations,
    issues: [],
    warnings,
    notes,
  };
}

// ─── Expense ────────────────────────────────────────────────────────────────

function expenseDraft(c: Command, ci: number, ctx: BuildContext): ExpenseDraft {
  const what = c.description?.trim() ? c.description.trim().toLowerCase() : c.category ? EXPENSE_LABELS[c.category].toLowerCase() : '';
  if (!(c.amount && c.amount > 0)) throw new Ask(`How much did you spend${what ? ` on ${what}` : ''}?`, { field: 'amount', cmd: ci });
  if (!c.category && !c.description?.trim()) {
    throw new Ask(`What was the ${money(c.amount)} spent on?`, { field: 'description', cmd: ci }, [
      { label: 'Transport', value: 'transport' },
      { label: 'Fuel / light', value: 'electricity' },
      { label: 'Rent', value: 'rent' },
      { label: 'Salary', value: 'salary' },
    ]);
  }
  const category = c.category ?? 'other';
  const paidMethod = c.method === 'mixed' ? null : c.method;
  const pay = paidMethod ? { paymentMethod: paidMethod, paymentAssumed: false } : { paymentMethod: 'cash' as const, paymentAssumed: true };
  const notes: string[] = [];
  if (pay.paymentAssumed) notes.push('Payment taken as cash.');
  return {
    kind: 'expense',
    amount: c.amount,
    category,
    description: c.description?.trim() || EXPENSE_LABELS[category],
    paymentMethod: pay.paymentMethod,
    paymentAssumed: pay.paymentAssumed,
    date: c.date ?? undefined,
    issues: [],
    warnings: dateWarnings(c.date, ctx.today),
    notes,
  };
}

// ─── Entry point ────────────────────────────────────────────────────────────

class Unsupported extends Error {}

/** Which number a stray amount was: offered for the command's kind of record. */
function roleOptions(c: Command, n: number): VoiceQuestionOption[] {
  const v = String(n);
  switch (c.action) {
    case 'sale':
      return [
        { label: 'Amount paid', value: `paid:${v}` },
        { label: 'Amount still owed', value: `owed:${v}` },
        { label: 'Price for one', value: `each:${v}` },
        { label: 'Total for the sale', value: `total:${v}` },
      ];
    case 'add_stock':
      return [
        { label: 'Cost for one', value: `each:${v}` },
        { label: 'Total cost', value: `total:${v}` },
        { label: 'Amount paid', value: `paid:${v}` },
        { label: 'Amount still owed', value: `owed:${v}` },
      ];
    default:
      return [];
  }
}

const ACTION_OPTIONS: VoiceQuestionOption[] = [
  { label: 'A sale', value: 'sale' },
  { label: 'Stock coming in', value: 'add_stock' },
  { label: 'Someone owes me', value: 'new_debt' },
  { label: 'Someone paid a debt', value: 'debt_payment' },
  { label: 'An expense', value: 'expense' },
];

/**
 * Numbers that can be heard two ways ("one-five" is ₦1,500 or ₦15,000). A price
 * takes the reading near the product's own price; anything else is asked. A
 * reading that isn't a round amount (₦2,005) is set aside when another is.
 */
function settleChoices(c: Command, ci: number, ctx: BuildContext): Command {
  if (!c.choices?.length) return c;
  const out: Command = { ...c, items: c.items.map((x) => ({ ...x })) };
  for (const ch of c.choices) {
    const round = ch.values.filter((v) => v % 50 === 0);
    const pool = round.length ? round : ch.values;
    const ask = (values: number[], whatFor: string) =>
      new Ask(`I heard "${ch.said}"${whatFor}. Was it ${values.map(money).join(' or ')}?`, ch.item !== undefined ? { field: ch.field, cmd: ci, item: ch.item } : { field: ch.field, cmd: ci }, values.map((v) => ({ label: money(v), value: String(v) })));
    if (ch.field === 'price' || ch.field === 'cost') {
      const it = out.items[ch.item ?? -1];
      if (!it) continue;
      const key = it.unitPrice === ch.values[0] ? 'unitPrice' : it.lineTotal === ch.values[0] ? 'lineTotal' : null;
      if (!key) continue; // changed since
      const p = it.productId ? ctx.products.find((x) => x.id === it.productId) : undefined;
      const ref = p ? (ch.field === 'cost' ? p.costPrice : p.sellingPrice) : 0;
      const qty = it.quantity ?? 1;
      const fits = ref > 0 ? pool.filter((v) => near(v, ref, 0.15) || near(v / qty, ref, 0.15)) : [];
      if (fits.length === 1) {
        it[key] = fits[0];
        continue;
      }
      throw ask(ch.values, ` for the ${p?.name ?? titleCase(it.name)}`);
    }
    const key = ch.field;
    if (out[key] !== ch.values[0]) continue;
    if (pool.length === 1) {
      out[key] = pool[0];
      continue;
    }
    throw ask(pool, '');
  }
  return out;
}

function draftFor(command: Command, ci: number, ctx: BuildContext): VoiceDraft {
  const c = settleChoices(command, ci, ctx);
  if (c.unplaced?.length && (c.action === 'sale' || c.action === 'add_stock')) {
    const n = c.unplaced[0];
    throw new Ask(`You said ${money(n)}. What was it?`, { field: 'which_number', cmd: ci }, roleOptions(c, n));
  }
  switch (c.action) {
    case 'sale':
      return saleDraft(c, ci, ctx);
    case 'add_stock':
      return stockDraft(c, ci, ctx);
    case 'new_debt':
      return debtDraft(c, ci, ctx);
    case 'debt_payment':
      return paymentDraft(c, ci, ctx);
    case 'expense':
      return expenseDraft(c, ci, ctx);
    default: {
      const who = c.person ? titleCase(c.person) : null;
      const amount = c.amount ?? c.paid ?? c.total ?? c.owed ?? c.unplaced?.[0] ?? null;
      if (who && amount !== null) {
        throw new Ask(`Did ${who} pay you ${money(amount)}, or does ${who} owe you ${money(amount)}?`, { field: 'action', cmd: ci }, [
          { label: `${who} paid me`, value: 'debt_payment' },
          { label: `${who} owes me`, value: 'new_debt' },
          { label: `${who} bought something`, value: 'sale' },
        ]);
      }
      if (amount !== null) throw new Ask(`What was the ${money(amount)} for?`, { field: 'action', cmd: ci }, ACTION_OPTIONS);
      throw new Ask('What do you want to record?', { field: 'action', cmd: ci }, ACTION_OPTIONS);
    }
  }
}

/**
 * Builds a draft for every command, or stops at the first thing that has to
 * be asked. Drafts are only returned for saving when every command is ready,
 * so a half-understood sentence never saves part of what was said.
 */
export function buildDrafts(commands: Command[], ctx: BuildContext): BuildResult {
  const drafts: VoiceDraft[] = [];
  if (!commands.length) return { status: 'unsupported', message: "I didn't catch anything to record.", drafts };
  for (let ci = 0; ci < commands.length; ci++) {
    try {
      drafts.push(draftFor(commands[ci], ci, ctx));
    } catch (err) {
      if (err instanceof Ask) return { status: 'ask', question: err.question, drafts };
      if (err instanceof Unsupported) return { status: 'unsupported', message: err.message, drafts };
      throw err;
    }
  }
  return { status: 'ready', drafts };
}
