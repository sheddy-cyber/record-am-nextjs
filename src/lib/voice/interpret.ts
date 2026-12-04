// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice interpreter
//
// Turns the model's reading (supabase/functions/voice-agent) into drafts the
// user can approve, or into ONE question. Nothing the model says is trusted
// on its own:
//   - every number must be quoted from the transcript and those words must
//     be able to mean that number;
//   - dates must be quoted, sensible, and agree with any weekday that was said;
//   - product and customer ids must exist, and must resemble what was said;
//   - required details that are missing become a question, never a default.
// Defaults that the manual forms also use (catalogue price, cash, today) are
// applied but marked, so the card can show them.
//
// No runtime imports outside this folder; unit-tested from Node.
// ============================================================

import type { ModelAction, ModelItem, ModelResult } from './model';
import { nameScore, normalizeText, personScore, spokenWords, wordSimilarity } from './textMatch';
import { getSaleUnitOptions } from '@/lib/shared/saleUnits';
import { candidateValues, derivedValues, isAmbiguous, numberIsSupported, phraseValues, quotedFrom, wordsMeanValue } from './spokenNumbers';
import type {
  DebtDraft,
  DraftPerson,
  ExpenseDraft,
  Interpretation,
  PaymentDraft,
  SaleDraft,
  SaleLine,
  StockDraft,
  StockLine,
  VoiceCustomer,
  VoiceDraft,
  VoiceOpenDebt,
  VoicePayMethod,
  VoiceProduct,
  VoiceQuestion,
} from './types';

export interface InterpretContext {
  /** Everything the user has said in this conversation (all turns). */
  transcript: string;
  today: string; // YYYY-MM-DD
  products: VoiceProduct[];
  customers: VoiceCustomer[];
  openDebts: VoiceOpenDebt[];
  /** Answers picked on the card, e.g. { 'a0.i1.product': '<id>', 'a0.person': 'new' }. */
  overrides?: Record<string, string>;
  /** Set by interpret(): numbers said that the reading does not use. */
  unexplained?: number[];
}

const EXPENSE_LABELS: Record<string, string> = {
  rent: 'Shop rent',
  electricity: 'Electricity / fuel for power',
  transport: 'Transport',
  salary: 'Staff salary',
  supplies: 'Supplies',
  maintenance: 'Repairs',
  marketing: 'Marketing',
  internet: 'Internet / data',
  water: 'Water',
  security: 'Security',
  damage: 'Damaged goods',
  other: 'Other expense',
};

const money = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const titleCase = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');

class Ask extends Error {
  question: VoiceQuestion;
  constructor(question: Omit<VoiceQuestion, 'source'>) {
    super(question.text);
    this.question = { ...question, source: 'check' };
  }
}

// ─── Units ──────────────────────────────────────────────────────────────────

const UNIT_GROUPS: string[][] = [
  ['piece', 'pieces', 'pcs', 'pc', 'unit', 'units', 'one', 'ones', 'item', 'items', 'sachet', 'sachets', 'wrap', 'wraps'],
  ['carton', 'cartons', 'ctn', 'ctns', 'box', 'boxes', 'case', 'cases', 'crate', 'crates'],
  ['pack', 'packs', 'packet', 'packets'],
  ['bag', 'bags', 'sack', 'sacks', 'bag s'],
  ['tin', 'tins', 'can', 'cans'],
  ['bottle', 'bottles'],
  ['dozen', 'dozens', 'doz'],
  ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms'],
  ['g', 'gram', 'grams'],
  ['litre', 'litres', 'liter', 'liters', 'l'],
  ['ml', 'millilitre', 'millilitres'],
  ['roll', 'rolls'],
  ['yard', 'yards'],
  ['metre', 'metres', 'meter', 'meters', 'm'],
  ['page', 'pages'],
  ['hour', 'hours'],
  ['session', 'sessions'],
];

function unitGroup(unit: string | null | undefined): number {
  if (!unit) return -1;
  const u = normalizeText(unit);
  return UNIT_GROUPS.findIndex((g) => g.includes(u));
}

/** Same kind of unit? Cartons, crates, cases and boxes count as one kind of bundle. */
function sameUnit(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false;
  if (normalizeText(a) === normalizeText(b)) return true;
  const ga = unitGroup(a);
  return ga >= 0 && ga === unitGroup(b);
}

const SMALL_GROUPS = new Set(['piece', 'tin', 'bottle']);

/**
 * The unit a bundle is broken into: a carton/bag/pack sells by the piece, and
 * people name that piece after what it is ("2 packs of Indomie" from a carton,
 * "3 bottles" from a crate). Dozens break into pieces, kg into g, litres into ml.
 */
function isChildUnit(spoken: string, baseUnit: string, childValue: string): boolean {
  if (sameUnit(spoken, childValue)) return true;
  const g = unitGroup(spoken);
  if (g < 0) return false;
  const name = UNIT_GROUPS[g][0];
  const base = UNIT_GROUPS[unitGroup(baseUnit)]?.[0];
  if (childValue !== 'piece') return false;
  if (SMALL_GROUPS.has(name)) return true;
  return name === 'pack' && (base === 'carton' || base === 'bag');
}

function singularUnit(spoken: string | null | undefined): string {
  const g = unitGroup(spoken);
  if (g >= 0) return UNIT_GROUPS[g][0];
  return spoken ? normalizeText(spoken).replace(/s$/, '') || 'piece' : 'piece';
}

/**
 * Words that can mean two amounts ("one-five": 1,500 or 15,000; "two thousand
 * five": 2,005 or 2,500) are accepted only when the chosen reading is close to
 * what the item normally costs; otherwise ask which one.
 */
function askIfAmbiguous(words: string | null, value: number, references: number[], what: string) {
  if (!isAmbiguous(words)) return;
  const near = references.some((r) => r > 0 && Math.abs(value - r) <= r * 0.3);
  if (near) return;
  const options = Array.from(candidateValues(words))
    .filter((v) => v >= 100)
    .sort((x, y) => x - y)
    .slice(0, 3)
    .map((v) => money(v));
  throw new Ask({ text: `For ${what}, did you mean ${options.join(' or ')}?`, field: 'which_number' });
}

// ─── Every number said must be used ─────────────────────────────────────────

const SIZE_TOKEN = /^\d+(\.\d+)?(cl|ml|kg|kgs|g|l|ltr|litre|litres|liter|liters|gram|grams|kilo|kilos)$/;

/** Numbers said in the conversation, sizes in product names ("50cl", "500g") aside. */
function saidPhrases(transcript: string): Set<number>[] {
  return phraseValues(withoutSizes(transcript));
}

function saidNumbers(transcript: string): Set<number> {
  return candidateValues(withoutSizes(transcript));
}

function withoutSizes(transcript: string): string {
  return transcript
    .toLowerCase()
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .split(/[\s]+/)
    .map((w) => w.replace(/[^a-z0-9.₦-]/g, ''))
    .filter((w) => !SIZE_TOKEN.test(w.replace(/^₦/, '')))
    .join(' ');
}

/**
 * Numbers that were said but that no field of the reading uses. A reading that
 * leaves out "250" in "Sold 2 Coke 250" would record the catalogue price instead,
 * so such a number means asking. 1 is left out: "a" and "one" are everywhere.
 */
function unexplainedNumbers(actions: ModelAction[], transcript: string, products: VoiceProduct[] = []): number[] {
  const quoted = new Set<number>();
  for (const a of actions) {
    // A price said that matches the catalogue ("one Peak powder 3,500") agrees with the record.
    if (a.kind === 'sale') {
      for (const i of a.items) {
        const p = products.find((x) => x.id === i.product_id);
        if (p) {
          quoted.add(p.sellingPrice);
          if (i.quantity) quoted.add(Math.round(p.sellingPrice * i.quantity * 100) / 100);
        }
      }
    }
    const words = [
      ...a.items.flatMap((i) => [i.quantity_words, i.price_words, i.selling_price_words, i.spoken_name]),
      a.amount_words,
      a.amount_paid_words,
      a.cash_part_words,
      a.transfer_part_words,
      a.discount_words,
      a.date_words,
      a.due_date_words,
      a.person,
      a.supplier,
      a.description,
    ];
    for (const w of words) {
      if (!w) continue;
      candidateValues(w).forEach((v) => quoted.add(v));
      // A phrase used in working something out ("two crates of 24") counts as used.
      phraseValues(w).forEach((set) => set.forEach((v) => quoted.add(v)));
      derivedValues(w).forEach((v) => quoted.add(v));
    }
    if (a.discount_percent) quoted.add(a.discount_percent);
  }
  const used = (v: number) => [...quoted].some((q) => Math.abs(q - v) < 0.001);
  // A phrase is one number however it reads ("half dozen" is 6 or 0.5): it is
  // used if any of its readings is. "a"/"one" (1) are everywhere, so ignored.
  return saidPhrases(transcript)
    .filter((readings) => [...readings].some((v) => v !== 1))
    .filter((readings) => ![...readings].some((v) => used(v)))
    .map((readings) => [...readings].filter((v) => v !== 1).sort((x, y) => y - x)[0]);
}

/**
 * True when no quantity was said for a sale item, so it counts as one. Not
 * when the item has its own quantity words, when the reading gives another
 * number without words, or when a number was said that nothing explains.
 */
function quantityUnsaid(item: ModelItem, ctx: InterpretContext): boolean {
  if (item.quantity_words && item.quantity_words.trim()) return false;
  // A number other than 1 without quoted words is unproven: the normal check asks.
  if (item.quantity !== null && item.quantity !== 1) return false;
  return (ctx.unexplained ?? []).length === 0;
}

/**
 * House rule: a product name said on its own ("Golden Penny rice") is a sale
 * of one. Used only when the model did not read it as anything, and only when
 * every word said belongs to one product's name and no number was said.
 */
function bareProductReading(ctx: InterpretContext): ModelResult | null {
  const fillers = new Set(['ehn', 'abeg', 'sha', 'oh', 'uh', 'um', 'ehm', 'please', 'pls', 'record', 'am']);
  const words = spokenWords(ctx.transcript).filter((w) => !fillers.has(w));
  if (!words.length || words.length > 5) return null;
  if (Array.from(saidNumbers(ctx.transcript)).some((v) => v !== 1)) return null;
  const fits = ctx.products.filter((p) => {
    const nameWords = normalizeText(p.name).split(' ');
    return words.every((w) => nameWords.some((n) => wordSimilarity(w, n) >= 0.6));
  });
  if (!fits.length) return null;
  const item: ModelItem = {
    spoken_name: words.join(' '),
    product_id: fits.length === 1 ? fits[0].id : null,
    quantity: null,
    quantity_words: null,
    unit: null,
    price: null,
    price_words: null,
    price_basis: null,
    selling_price: null,
    selling_price_words: null,
  };
  const action: ModelAction = {
    kind: 'sale', items: [item], person: null, person_id: null, supplier: null, amount: null, amount_words: null,
    payment_method: null, amount_paid: null, amount_paid_words: null, cash_part: null, cash_part_words: null,
    transfer_part: null, transfer_part_words: null, discount: null, discount_words: null, discount_percent: null,
    date: null, date_words: null, due_date: null, due_date_words: null, category: null, description: null,
  };
  return { outcome: 'actions', actions: [action], question: null, missing: null, unsupported_reason: null, suggestion: null };
}

/**
 * If the reading counts in the product's own unit (or none) but the user
 * clearly named a different unit ("2 packs" of a carton product), ask rather
 * than record whole cartons. Only for one-item commands, where the unit word
 * can't belong to another item.
 */
/**
 * "500ml" read as quantity 0.5 (litres) with unit "ml": the words count small
 * units, so use the number the words say. Only when the two agree exactly.
 */
function smallUnitQuantity(item: ModelItem, baseUnit: string, ctx: InterpretContext): ModelItem {
  if (!item.unit || item.quantity === null || sameUnit(item.unit, baseUnit)) return item;
  if (trusted(item.quantity, item.quantity_words, ctx)) return item;
  const child = getSaleUnitOptions({ unit: baseUnit }).find((o, i) => i > 0 && isChildUnit(item.unit!, baseUnit, o.value));
  if (!child || child.stockFactor === 1) return item;
  const inSmallUnits = Math.round((item.quantity / child.stockFactor) * 1000) / 1000;
  return trusted(inSmallUnits, item.quantity_words, ctx) ? { ...item, quantity: inSmallUnits } : item;
}

function unitSafetyNet(item: ModelItem, baseUnit: string, itemCount: number, ctx: InterpretContext, verb: 'sell' | 'add') {
  if (itemCount !== 1) return;
  if (item.unit && !sameUnit(item.unit, baseUnit)) return;
  // Only a unit counted out ("2 packs", "two cartons", "a crate") says how it
  // was counted; a unit word in a description ("the refill pack") does not.
  const said = normalizeText(ctx.transcript).split(' ');
  const ignore = new Set(['one', 'ones', 'm', 'l', 'g', 'item', 'items', 'unit', 'units']);
  const mentioned = said.filter(
    (w, i) => !ignore.has(w) && unitGroup(w) >= 0 && i > 0 && candidateValues(said[i - 1]).size > 0,
  );
  if (!mentioned.length || mentioned.some((w) => sameUnit(w, baseUnit))) return;
  throw new Ask({
    text: `You said ${mentioned[0]}, but ${item.spoken_name || 'it'} is counted in ${baseUnit}s. How many ${baseUnit}s did you ${verb}?`,
    field: 'unit',
  });
}

// ─── Dates ──────────────────────────────────────────────────────────────────

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function parseDay(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}
const dayDiff = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 86_400_000);

function checkDate(
  value: string | null,
  words: string | null,
  ctx: InterpretContext,
  mode: 'past' | 'future',
  askText: string,
): string | undefined {
  if (!value) return undefined;
  // "today" filled in without being said is just the default.
  if (value === ctx.today && !quotedFrom(words, ctx.transcript)) return undefined;
  const today = parseDay(ctx.today)!;
  const date = parseDay(value);
  const quoted = quotedFrom(words, ctx.transcript);
  if (!date || !quoted) throw new Ask({ text: askText, field: mode === 'past' ? 'date' : 'due_date' });
  const diff = dayDiff(date, today);
  const saysWeekday = WEEKDAYS.some((d) => normalizeText(words!).split(' ').includes(d));
  if (!saysWeekday && mode === 'past' && (diff > 0 || diff < -62)) throw new Ask({ text: askText, field: 'date' });
  if (!saysWeekday && mode === 'future' && (diff < 0 || diff > 400)) throw new Ask({ text: askText, field: 'due_date' });
  const w = normalizeText(words!);
  if (/\byesterday\b/.test(w) && diff !== -1) throw new Ask({ text: askText, field: 'date' });
  if (/\btoday\b/.test(w) && diff !== 0) throw new Ask({ text: askText, field: 'date' });
  if (/\btomorrow\b/.test(w) && diff !== 1) throw new Ask({ text: askText, field: 'due_date' });
  const named = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(w));
  if (named >= 0) {
    // A weekday on its own has one meaning (the coming one, or the last one);
    // with "next"/"last" it can mean that week or the one after, so either is accepted.
    const step = mode === 'future' ? 1 : -1;
    let day = today.getUTCDay();
    let offset = 0;
    do {
      offset += step;
      day = (day + step + 7) % 7;
    } while (day !== named);
    const nearest = new Date(today.getTime() + offset * 86_400_000);
    const further = new Date(nearest.getTime() + step * 7 * 86_400_000);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const qualified = /\b(next|last|coming|following|previous)\b/.test(w);
    if (value === iso(nearest) || (qualified && value === iso(further))) return value;
    if (!qualified) return iso(nearest);
    throw new Ask({ text: askText, field: mode === 'past' ? 'date' : 'due_date' });
  }
  if (mode === 'past' && diff === 0) return undefined;
  return value;
}

// ─── Names ──────────────────────────────────────────────────────────────────

/** Name words (sizes aside) that nothing said matches: "Peak Milk Tin" has one for "peak milk". */
function extraWords(name: string, said: string[]) {
  return normalizeText(name)
    .split(' ')
    .filter((w) => w.length >= 2 && !/^\d+[a-z]*$/.test(w))
    .filter((w) => !said.some((x) => wordSimilarity(w, x) >= 0.5)).length;
}

/** Share of the words said that the name accounts for: "Peak Milk Powder" covers all of "peak milk". */
function coverage(name: string, said: string[]) {
  if (!said.length) return 0;
  const words = normalizeText(name).split(' ').filter((w) => w.length >= 2);
  return said.filter((s) => words.some((w) => wordSimilarity(w, s) >= 0.6)).length / said.length;
}

function resolveProduct(
  item: ModelItem,
  key: string,
  ctx: InterpretContext,
  allowNew: boolean,
): { product: VoiceProduct | null; isNew: boolean } {
  const chosen = ctx.overrides?.[key];
  if (chosen === 'new' && allowNew) return { product: null, isNew: true };
  if (chosen) {
    const p = ctx.products.find((x) => x.id === chosen);
    if (p) return { product: p, isNew: false };
  }
  const said = spokenWords(item.spoken_name);
  const scored = ctx.products
    .map((p) => ({ p, score: nameScore(p.name, said), extra: extraWords(p.name, said), covers: coverage(p.name, said) }))
    .sort((a, b) => b.score - a.score || a.extra - b.extra);
  const choices = (list: typeof scored) => {
    const options = list.slice(0, 4).map((x) => ({ label: x.p.name, key, value: x.p.id }));
    if (allowNew) options.push({ label: `New product: ${titleCase(item.spoken_name)}`, key, value: 'new' });
    return options;
  };
  /**
   * Products that fit what was said as well as `pick`, name nothing extra that
   * wasn't said, and account for most of what was said. One shared word in a
   * longer description ("the refill PACK" vs "Groundnut Pack") is no rival:
   * there the model's reading of the meaning decides.
   */
  const rivalsOf = (pick: (typeof scored)[number]) =>
    scored.filter(
      (x) => x.p.id !== pick.p.id && x.score >= 0.75 && x.score >= pick.score - 0.05 && x.extra <= pick.extra && x.covers >= 0.5,
    );
  const byModel = item.product_id ? scored.find((x) => x.p.id === item.product_id) : undefined;
  if (byModel) {
    const rivals = rivalsOf(byModel);
    if (rivals.length) {
      throw new Ask({ text: `Which product is "${item.spoken_name}"?`, field: 'product', options: choices([byModel, ...rivals]) });
    }
    const better = scored.find((x) => x.p.id !== byModel.p.id && x.score >= byModel.score + 0.35 && x.score >= 0.75 && x.covers >= 0.5);
    // The model's choice stands unless the name barely resembles what was said
    // and another product clearly does.
    if (!better || byModel.score >= 0.6) return { product: byModel.p, isNew: false };
  }
  const top = scored[0];
  if (top && top.score >= 0.75 && rivalsOf(top).length === 0) return { product: top.p, isNew: false };
  const close = top ? [top, ...rivalsOf(top)] : [];
  if (close.length >= 2 || (top && top.score >= 0.45)) {
    const list = close.length >= 2 ? close : scored.filter((x) => x.score >= 0.45);
    throw new Ask({ text: `Which product is "${item.spoken_name}"?`, field: 'product', options: choices(list) });
  }
  if (allowNew) return { product: null, isNew: true };
  throw new Ask({
    text: `I can't find "${item.spoken_name}" in your products. Which product was it?`,
    field: 'product',
  });
}

function resolvePerson(
  said: string | null,
  modelId: string | null,
  key: string,
  ctx: InterpretContext,
  pool: VoiceCustomer[],
  allowNew: boolean,
  askWho: string,
): DraftPerson {
  const chosen = ctx.overrides?.[key];
  if (chosen === 'new' && said && allowNew) return { name: titleCase(said), isNew: true };
  if (chosen) {
    const c = ctx.customers.find((x) => x.id === chosen);
    if (c) return { id: c.id, name: c.name, isNew: false };
  }
  if (!said || !said.trim()) throw new Ask({ text: askWho, field: 'person' });
  const scored = pool.map((c) => ({ c, score: personScore(c.name, said) })).sort((a, b) => b.score - a.score);
  const byModel = modelId ? pool.find((c) => c.id === modelId) : undefined;
  if (byModel) {
    const s = personScore(byModel.name, said);
    const rival = scored.find((x) => x.c.id !== byModel.id && x.score >= s - 0.05 && x.score >= 0.7);
    if (s >= 0.6 && !rival) return { id: byModel.id, name: byModel.name, isNew: false };
  }
  const exact = pool.filter((c) => normalizeText(c.name) === normalizeText(said));
  if (exact.length === 1) return { id: exact[0].id, name: exact[0].name, isNew: false };
  const close = scored.filter((x) => x.score >= 0.7 && x.score >= scored[0].score - 0.1);
  if (close.length === 1 && close[0].score >= 0.82) return { id: close[0].c.id, name: close[0].c.name, isNew: false };
  if (close.length >= 1) {
    const options = close.slice(0, 4).map((x) => ({ label: x.c.name, key, value: x.c.id }));
    if (allowNew) options.push({ label: `New customer: ${titleCase(said)}`, key, value: 'new' });
    throw new Ask({ text: `Which ${titleCase(said)}?`, field: 'person', options });
  }
  if (!allowNew) throw new Ask({ text: `I can't find "${titleCase(said)}". Who was it?`, field: 'person' });
  return { name: titleCase(said), isNew: true };
}

// ─── Numbers ────────────────────────────────────────────────────────────────

function trusted(value: number | null, words: string | null, ctx: InterpretContext) {
  return value !== null && value >= 0 && numberIsSupported(value, words, ctx.transcript);
}

function paymentOf(raw: ModelAction['payment_method']): { method: VoicePayMethod; assumed: boolean; credit: boolean } {
  if (raw === 'credit') return { method: 'cash', assumed: false, credit: true };
  if (raw === 'cash' || raw === 'transfer' || raw === 'pos' || raw === 'mixed') return { method: raw, assumed: false, credit: false };
  return { method: 'cash', assumed: true, credit: false };
}

// ─── Per action ─────────────────────────────────────────────────────────────

function saleDraft(a: ModelAction, ai: number, ctx: InterpretContext): SaleDraft {
  if (!a.items.length) throw new Ask({ text: 'What did you sell?', field: 'items' });
  const notes: string[] = [];
  const issues: string[] = [];
  const lines: SaleLine[] = a.items.map((said, ii) => {
    // On a sale, a "selling price" the model filled in is simply the price.
    let item: ModelItem =
      said.price === null && said.selling_price !== null
        ? { ...said, price: said.selling_price, price_words: said.selling_price_words, selling_price: null, selling_price_words: null }
        : said;
    const key = `a${ai}.i${ii}`;
    const { product } = resolveProduct(item, `${key}.product`, ctx, false);
    const p = product!;
    const options = getSaleUnitOptions({ unit: p.unit });
    let unitOption = options[0];
    unitSafetyNet(item, p.unit, a.items.length, ctx, 'sell');
    item = smallUnitQuantity(item, p.unit, ctx);
    if (quantityUnsaid(item, ctx)) {
      // House rule: a sale with no quantity said ("Coke", "I sold rice") is one.
      item = { ...item, quantity: 1, quantity_words: null };
      if (!notes.includes('Quantity taken as 1.')) notes.push('Quantity taken as 1.');
    } else if (!trusted(item.quantity, item.quantity_words, ctx) || !item.quantity) {
      throw new Ask({ text: `How many ${p.name} did you sell?`, field: 'quantity' });
    }
    if (item.unit && !sameUnit(item.unit, p.unit)) {
      const child = options.find((o, i) => i > 0 && isChildUnit(item.unit!, p.unit, o.value));
      if (!child || child.stockFactor === 1) {
        throw new Ask({
          text: `${p.name} is counted in ${p.unit}s. How many ${p.unit}s did you sell?`,
          field: 'unit',
        });
      }
      unitOption = child;
    }
    const quantity = item.quantity as number; // set above: said and checked, or 1
    let unitPrice: number;
    let priceFrom: SaleLine['priceFrom'];
    const catalogueUnitPrice = round2(p.sellingPrice * unitOption.stockFactor);
    const priceIsCatalogueCopy =
      item.price !== null && !trusted(item.price, item.price_words, ctx) && Math.abs(item.price - catalogueUnitPrice) < 0.01;
    if (item.price !== null && item.price !== undefined && !priceIsCatalogueCopy) {
      if (!trusted(item.price, item.price_words, ctx) || item.price <= 0) {
        throw new Ask({ text: `What was the price of the ${p.name}?`, field: 'price' });
      }
      askIfAmbiguous(item.price_words, item.price, [catalogueUnitPrice, catalogueUnitPrice * (item.quantity ?? 1)], `the ${p.name}`);
      let basis = item.price_basis;
      if (!basis) {
        if (quantity === 1) basis = 'each';
        else if (catalogueUnitPrice > 0 && Math.abs(item.price - catalogueUnitPrice) <= catalogueUnitPrice * 0.3) basis = 'each';
        else if (catalogueUnitPrice > 0 && Math.abs(item.price / quantity - catalogueUnitPrice) <= catalogueUnitPrice * 0.3) basis = 'line_total';
        else throw new Ask({ text: `Is ${money(item.price)} for each ${p.name} or for all ${quantity}?`, field: 'price_basis' });
      }
      unitPrice = basis === 'line_total' ? round2(item.price / quantity) : item.price;
      priceFrom = 'said';
    } else {
      if (!(catalogueUnitPrice > 0)) throw new Ask({ text: `How much did you sell the ${p.name} for?`, field: 'price' });
      unitPrice = catalogueUnitPrice;
      priceFrom = 'catalogue';
    }
    const stockQty = round2(quantity * unitOption.stockFactor);
    if (!p.isService && p.stock !== null && stockQty > p.stock + 1e-9) {
      issues.push(`Only ${p.stock} ${p.unit}${p.stock === 1 ? '' : 's'} of ${p.name} in stock.`);
    }
    return {
      productId: p.id,
      name: p.name,
      quantity,
      unit: unitOption.value,
      unitLabel: unitOption.label,
      stockFactor: unitOption.stockFactor,
      stockQty,
      unitPrice,
      priceFrom,
      lineTotal: round2(unitPrice * quantity),
      available: p.isService ? null : p.stock,
      isService: p.isService,
    };
  });
  if (lines.some((l) => l.priceFrom === 'catalogue')) notes.push('Price from your product list.');

  const subtotal = round2(lines.reduce((n, l) => n + l.lineTotal, 0));
  let discount = 0;
  if (a.discount !== null && a.discount !== undefined && a.discount > 0) {
    if (!trusted(a.discount, a.discount_words, ctx)) throw new Ask({ text: 'How much discount did you give?', field: 'discount' });
    discount = a.discount;
  } else if (a.discount_percent && a.discount_percent > 0) {
    if (!quotedFrom(a.discount_words, ctx.transcript) || !wordsMeanValue(a.discount_words, a.discount_percent)) {
      throw new Ask({ text: 'How much discount did you give?', field: 'discount' });
    }
    discount = round2((subtotal * a.discount_percent) / 100);
  }
  if (discount > subtotal) throw new Ask({ text: `The discount is more than the sale (${money(subtotal)}). How much discount?`, field: 'discount' });
  const total = round2(subtotal - discount);

  const pay = paymentOf(a.payment_method);
  let amountPaid = pay.credit ? 0 : total;
  let cashAmount: number | undefined;
  let transferAmount: number | undefined;
  const paidSaid = a.amount_paid !== null && a.amount_paid !== undefined && a.amount_paid > 0;
  // An unquoted "amount paid" equal to the total just means fully paid.
  const paidIsJustTotal = paidSaid && !trusted(a.amount_paid, a.amount_paid_words, ctx) && Math.abs(a.amount_paid! - total) <= 0.5;
  if (paidSaid && !paidIsJustTotal && pay.method !== 'mixed') {
    if (!trusted(a.amount_paid, a.amount_paid_words, ctx)) throw new Ask({ text: 'How much was paid now?', field: 'amount_paid' });
    if (a.amount_paid! > total + 0.5) {
      throw new Ask({ text: `${money(a.amount_paid!)} is more than the total ${money(total)}. What was the price?`, field: 'price' });
    }
    // Also "credit" with something paid: that is a part payment.
    amountPaid = a.amount_paid!;
  }
  if (pay.method === 'mixed' && !pay.credit) {
    const cashOk = trusted(a.cash_part, a.cash_part_words, ctx);
    const transferOk = trusted(a.transfer_part, a.transfer_part_words, ctx);
    if (!cashOk && !transferOk) throw new Ask({ text: 'How much was cash and how much was transfer?', field: 'split' });
    if (cashOk && transferOk) {
      cashAmount = a.cash_part!;
      transferAmount = a.transfer_part!;
    } else if (cashOk) {
      cashAmount = a.cash_part!;
      transferAmount = round2(total - cashAmount); // "10k cash, the rest transfer"
    } else {
      transferAmount = a.transfer_part!;
      cashAmount = round2(total - transferAmount);
    }
    amountPaid = round2(cashAmount + transferAmount);
    if (cashAmount < 0 || transferAmount < 0 || amountPaid > total + 0.5) {
      throw new Ask({ text: 'How much was cash and how much was transfer?', field: 'split' });
    }
  }
  const amountOwed = round2(Math.max(0, total - amountPaid));

  let customer: DraftPerson | null = null;
  if (a.person && a.person.trim()) {
    customer = resolvePerson(a.person, a.person_id, `a${ai}.person`, ctx, ctx.customers, true, 'Who bought it?');
  }
  if (amountOwed > 0 && !customer) {
    customer = resolvePerson(null, null, `a${ai}.person`, ctx, ctx.customers, true, 'Who is owing for this?');
  }
  if (customer?.isNew) notes.push(`New customer: ${customer.name}.`);
  if (pay.assumed && amountPaid > 0) notes.push('Payment taken as cash.');

  const dueDate = checkDate(a.due_date, a.due_date_words, ctx, 'future', 'When will they pay?');
  const date = checkDate(a.date, a.date_words, ctx, 'past', 'Which day was the sale?');
  if (dueDate && amountOwed <= 0) notes.push('Due date ignored: the sale is fully paid.');

  return {
    kind: 'sale',
    lines,
    customer,
    paymentMethod: pay.method,
    paymentAssumed: pay.assumed && amountPaid > 0,
    subtotal,
    discount,
    total,
    amountPaid,
    amountOwed,
    cashAmount,
    transferAmount,
    dueDate: amountOwed > 0 ? dueDate : undefined,
    date,
    issues,
    notes,
  };
}

function stockDraft(a: ModelAction, ai: number, ctx: InterpretContext): StockDraft {
  if (!a.items.length) throw new Ask({ text: 'What goods came in?', field: 'items' });
  const notes: string[] = [];
  const lines: StockLine[] = a.items.map((item, ii) => {
    const key = `a${ai}.i${ii}`;
    const { product, isNew } = resolveProduct(item, `${key}.product`, ctx, true);
    const name = product ? product.name : titleCase(item.spoken_name);
    if (!trusted(item.quantity, item.quantity_words, ctx) || !item.quantity) {
      throw new Ask({ text: `How many ${name} came in?`, field: 'quantity' });
    }
    if (product) unitSafetyNet(item, product.unit, a.items.length, ctx, 'add');
    let factor = 1;
    let unit = product ? product.unit : singularUnit(item.unit);
    if (product && item.unit && !sameUnit(item.unit, product.unit)) {
      const child = getSaleUnitOptions({ unit: product.unit }).find((o, i) => i > 0 && isChildUnit(item.unit!, product.unit, o.value));
      if (!child || child.stockFactor === 1) {
        throw new Ask({ text: `${product.name} is counted in ${product.unit}s. How many ${product.unit}s came in?`, field: 'unit' });
      }
      factor = child.stockFactor;
      unit = product.unit;
    }
    const quantity = round2(item.quantity * factor);

    let unitCost: number;
    let costFrom: StockLine['costFrom'];
    const costIsCatalogueCopy =
      item.price !== null && product !== null && !trusted(item.price, item.price_words, ctx) && Math.abs(item.price - product.costPrice * factor) < 0.01;
    if (item.price !== null && item.price !== undefined && !costIsCatalogueCopy) {
      if (!trusted(item.price, item.price_words, ctx) || item.price <= 0) {
        throw new Ask({ text: `How much did each ${name} cost you?`, field: 'cost' });
      }
      askIfAmbiguous(item.price_words, item.price, product ? [product.costPrice * factor, product.costPrice * factor * item.quantity!] : [], `each ${name}`);
      let basis = item.price_basis;
      if (!basis) {
        if (item.quantity === 1) basis = 'each';
        else if (product && product.costPrice > 0 && Math.abs(item.price - product.costPrice * factor) <= product.costPrice * factor * 0.35) basis = 'each';
        else if (product && product.costPrice > 0 && Math.abs(item.price / item.quantity - product.costPrice * factor) <= product.costPrice * factor * 0.35) basis = 'line_total';
        else throw new Ask({ text: `Is ${money(item.price)} for each ${name} or for all ${item.quantity}?`, field: 'price_basis' });
      }
      const perSpokenUnit = basis === 'line_total' ? item.price / item.quantity : item.price;
      unitCost = round2(perSpokenUnit / factor);
      costFrom = 'said';
    } else if (product && product.costPrice > 0) {
      unitCost = product.costPrice;
      costFrom = 'catalogue';
    } else {
      throw new Ask({ text: `How much did you buy each ${name}?`, field: 'cost' });
    }

    let sellingPrice: number;
    let sellingFrom: StockLine['sellingFrom'];
    const sellingIsCatalogueCopy =
      item.selling_price !== null &&
      product !== null &&
      !trusted(item.selling_price, item.selling_price_words, ctx) &&
      Math.abs(item.selling_price - product.sellingPrice * factor) < 0.01;
    if (item.selling_price !== null && item.selling_price !== undefined && !sellingIsCatalogueCopy) {
      if (!trusted(item.selling_price, item.selling_price_words, ctx) || item.selling_price <= 0) {
        throw new Ask({ text: `What price will you sell each ${name}?`, field: 'selling_price' });
      }
      sellingPrice = round2(item.selling_price / factor);
      sellingFrom = 'said';
    } else if (product && product.sellingPrice > 0) {
      sellingPrice = product.sellingPrice;
      sellingFrom = 'catalogue';
    } else {
      throw new Ask({ text: `What price will you sell each ${name}?`, field: 'selling_price' });
    }
    if (isNew) notes.push(`New product: ${name}.`);
    const costChoiceNeeded = Boolean(
      product && costFrom === 'said' && (product.stock ?? 0) > 0 && product.costPrice > 0 && Math.abs(unitCost - product.costPrice) >= 0.01,
    );
    return { productId: product?.id, name, isNew, quantity, unit, unitCost, costFrom, sellingPrice, sellingFrom, costChoiceNeeded };
  });
  if (lines.some((l) => l.costFrom === 'catalogue')) notes.push('Cost price from your product list.');
  const date = checkDate(a.date, a.date_words, ctx, 'past', 'Which day did the goods come in?');
  return {
    kind: 'add_stock',
    lines,
    supplier: a.supplier && a.supplier.trim() ? titleCase(a.supplier) : undefined,
    date,
    issues: [],
    notes,
  };
}

function debtDraft(a: ModelAction, ai: number, ctx: InterpretContext): DebtDraft {
  const customer = resolvePerson(a.person, a.person_id, `a${ai}.person`, ctx, ctx.customers, true, 'Who is owing you?');
  if (!trusted(a.amount, a.amount_words, ctx) || !a.amount) {
    throw new Ask({ text: `How much does ${customer.name} owe?`, field: 'amount' });
  }
  askIfAmbiguous(a.amount_words, a.amount!, [], 'the amount');
  const dueDate = checkDate(a.due_date, a.due_date_words, ctx, 'future', 'When will they pay?');
  const notes = customer.isNew ? [`New customer: ${customer.name}.`] : [];
  return {
    kind: 'new_debt',
    customer,
    amount: a.amount,
    dueDate,
    note: a.description?.trim() || undefined,
    issues: [],
    notes,
  };
}

function paymentDraft(a: ModelAction, ai: number, ctx: InterpretContext): PaymentDraft {
  const debtorIds = new Set(ctx.openDebts.map((d) => d.customerId).filter(Boolean) as string[]);
  const debtorNames = new Set(ctx.openDebts.map((d) => normalizeText(d.customerName)));
  const debtors = ctx.customers.filter((c) => debtorIds.has(c.id) || debtorNames.has(normalizeText(c.name)));
  let customer: DraftPerson;
  try {
    customer = resolvePerson(a.person, a.person_id, `a${ai}.person`, ctx, debtors, false, 'Who paid?');
  } catch (err) {
    if (err instanceof Ask && a.person && !err.question.options?.length) {
      const known = ctx.customers.find((c) => personScore(c.name, a.person!) >= 0.82);
      const who = known?.name ?? titleCase(a.person);
      throw new Ask({ text: `${who} has no open debt. Who paid?`, field: 'person' });
    }
    throw err;
  }
  if (!trusted(a.amount, a.amount_words, ctx) || !a.amount) {
    throw new Ask({ text: `How much did ${customer.name} pay?`, field: 'amount' });
  }
  askIfAmbiguous(a.amount_words, a.amount!, [], 'the amount');
  const debts = ctx.openDebts
    .filter((d) => (customer.id && d.customerId === customer.id) || normalizeText(d.customerName) === normalizeText(customer.name))
    .filter((d) => d.balance > 0)
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const totalOwed = round2(debts.reduce((n, d) => n + d.balance, 0));
  const issues: string[] = [];
  if (a.amount > totalOwed + 0.5) issues.push(`${customer.name} only owes ${money(totalOwed)}.`);
  let left = Math.min(a.amount, totalOwed);
  const allocations = debts
    .map((d) => {
      const take = round2(Math.min(left, d.balance));
      left = round2(left - take);
      return { debtId: d.id, amount: take, balanceBefore: d.balance };
    })
    .filter((x) => x.amount > 0);
  const pay = paymentOf(a.payment_method === 'credit' ? null : a.payment_method);
  const notes: string[] = [];
  if (pay.assumed) notes.push('Payment taken as cash.');
  if (allocations.length > 1) notes.push('Paid against the oldest debts first.');
  if (a.date && a.date !== ctx.today) notes.push('Recorded as paid today: payments cannot be back-dated.');
  return {
    kind: 'debt_payment',
    customer,
    amount: a.amount,
    paymentMethod: pay.method === 'mixed' ? 'cash' : pay.method,
    paymentAssumed: pay.assumed,
    totalOwed,
    openDebts: debts.map((d) => ({ debtId: d.id, balance: d.balance })),
    allocations,
    issues,
    notes,
  };
}

function expenseDraft(a: ModelAction, _ai: number, ctx: InterpretContext): ExpenseDraft {
  if (!trusted(a.amount, a.amount_words, ctx) || !a.amount) {
    const what = a.description?.trim() ? ` on ${a.description.trim().toLowerCase()}` : '';
    throw new Ask({ text: `How much did you spend${what}?`, field: 'amount' });
  }
  askIfAmbiguous(a.amount_words, a.amount!, [], 'the amount');
  const category = a.category && EXPENSE_LABELS[a.category] ? a.category : 'other';
  const pay = paymentOf(a.payment_method === 'credit' || a.payment_method === 'mixed' ? null : a.payment_method);
  const date = checkDate(a.date, a.date_words, ctx, 'past', 'Which day was this expense?');
  const notes: string[] = [];
  if (pay.assumed) notes.push('Payment taken as cash.');
  return {
    kind: 'expense',
    amount: a.amount,
    category,
    description: a.description?.trim() || EXPENSE_LABELS[category],
    paymentMethod: pay.method,
    paymentAssumed: pay.assumed,
    date,
    issues: [],
    notes,
  };
}

// ─── Entry point ────────────────────────────────────────────────────────────

export function interpret(result: ModelResult | null | undefined, ctx: InterpretContext): Interpretation {
  if (!result || typeof result !== 'object') {
    return { status: 'unsupported', drafts: [], message: "I couldn't understand that.", suggestion: 'Try again, or type it.' };
  }
  const bare = result.outcome !== 'actions' || !(result.actions ?? []).length ? bareProductReading(ctx) : null;
  if (bare) return interpret(bare, ctx);
  if (result.outcome === 'unsupported') {
    return {
      status: 'unsupported',
      drafts: [],
      message: result.unsupported_reason || "That isn't something I can record by voice.",
      suggestion: result.suggestion || undefined,
    };
  }
  const actionsSoFar = Array.isArray(result.actions) ? result.actions : [];
  // House rule: goods with nothing saying they came in are a sale. If the model
  // asks "sale or stock?" anyway, record the goods it understood as a sale.
  if (
    result.outcome === 'ask' &&
    result.missing === 'kind' &&
    actionsSoFar.length > 0 &&
    actionsSoFar.every((a) => (a.kind === 'sale' || a.kind === 'add_stock') && a.items.length > 0)
  ) {
    const asSales = actionsSoFar.map((a) => ({ ...a, kind: 'sale' as const }));
    return interpret({ ...result, outcome: 'actions', actions: asSales, question: null, missing: null }, ctx);
  }
  if (
    result.outcome === 'ask' &&
    (result.missing === 'person' || result.missing === 'quantity') &&
    actionsSoFar.length > 0 &&
    actionsSoFar.every((a) => a.kind === 'sale' && a.items.length > 0)
  ) {
    return interpret({ ...result, outcome: 'actions', question: null, missing: null }, ctx);
  }
  if (result.outcome === 'ask') {
    return {
      status: 'ask',
      drafts: [],
      question: { text: result.question || 'Can you say that again with more detail?', field: result.missing || 'unknown', source: 'model' },
    };
  }
  const actions = Array.isArray(result.actions) ? result.actions : [];
  if (actions.length === 0) {
    return {
      status: 'unsupported',
      drafts: [],
      message: "I didn't hear a sale, stock, debt or expense in that.",
      suggestion: 'Try: "I sold two bags of rice, 85k each".',
    };
  }
  const drafts: VoiceDraft[] = [];
  const unexplained = unexplainedNumbers(actions, ctx.transcript, ctx.products);
  ctx = { ...ctx, unexplained };
  try {
    actions.forEach((a, ai) => {
      switch (a.kind) {
        case 'sale':
          drafts.push(saleDraft(a, ai, ctx));
          break;
        case 'add_stock':
          drafts.push(stockDraft(a, ai, ctx));
          break;
        case 'new_debt':
          drafts.push(debtDraft(a, ai, ctx));
          break;
        case 'debt_payment':
          drafts.push(paymentDraft(a, ai, ctx));
          break;
        case 'expense':
          drafts.push(expenseDraft(a, ai, ctx));
          break;
        default:
          throw new Ask({ text: 'Was that a sale, new stock, a debt or an expense?', field: 'kind' });
      }
    });
    if (unexplained.length) {
      const n = unexplained[0];
      throw new Ask({ text: `You said ${n.toLocaleString('en-NG')}. What was it for?`, field: 'which_number' });
    }
  } catch (err) {
    if (err instanceof Ask) return { status: 'ask', drafts, question: err.question };
    throw err;
  }
  return { status: 'ready', drafts };
}

export const expenseCategoryLabel = (value: string) => EXPENSE_LABELS[value] ?? EXPENSE_LABELS.other;
