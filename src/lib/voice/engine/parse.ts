// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: reading a whole sentence
//
// The transcript is read as a whole before anything is asked:
//   1. numbers are joined ("two thousand five hundred" → 2500) and
//      self-corrections applied ("2 bags, sorry 3" → 3);
//   2. product names, people, units and dates are found (fuzzy, so
//      "H P charger" is the HP Charger and "Welington" is Wellington);
//   3. what happened is worked out from who did what (a customer "bought"
//      = a sale; "I bought … from" = stock coming in; "spent" = expense…);
//   4. every number gets a role from the words around it: quantity, price
//      each, amount for the line, total, paid, owed, discount, cash part…
// The result is a Command of facts that were said. Nothing is computed here:
// build.ts works out totals, payments and debts. Words that could not be
// placed are reported so the language model can be asked to read them.
// ============================================================

import { emptyCommand, emptyItem, type Command, type CommandItem, type Reading, type VoiceAction } from './command';
import { findDates, type FoundDate } from './dates';
import {
  CASH_WORDS,
  CORRECTION_MARKERS,
  CREDIT_PHRASES,
  DEBT_WORDS,
  DISCOUNT_WORDS,
  EXPENSE_WORDS,
  FILLERS,
  FIRST_PERSON,
  FULL_PHRASES,
  LOAN_WORDS,
  OWE_WORDS,
  PAY_WORDS,
  POS_WORDS,
  PRICE_WORDS,
  PRONOUNS,
  REPAY_WORDS,
  SALE_WORDS,
  SPEND_WORDS,
  STOCK_WORDS,
  STOP,
  TAKE_WORDS,
  TITLES,
  TOTAL_WORDS,
  TRANSFER_WORDS,
  UNIT_WORDS,
} from './lexicon';
import { isKnownPersonWord, nameWords, pickPerson, pickProduct, productCandidates, wordSim, type Candidate, type EnginePerson, type EngineProduct } from './match';
import { normalizeText, tokenize, titleCase, type Tok } from './text';
import type { EngineAccount } from './types';

export interface ReadContext {
  today: string;
  products: EngineProduct[];
  customers: EnginePerson[];
  suppliers: EnginePerson[];
  /** Customers who owe the shop money now. */
  debtors: { id?: string; name: string; balance: number }[];
  /** Words said before for a product, learned from earlier choices ("charger" → HP Charger's id). */
  aliases?: Record<string, string>;
  /** The shop's bank accounts and POS terminals ("transfer to Opay" names one). */
  accounts?: EngineAccount[];
}

type Cls = 'num' | 'date' | 'filler' | 'stop' | 'pron' | 'cue' | 'unit' | 'product' | 'person' | 'item' | 'account' | 'content';

/** A bank account or POS terminal named in the sentence. */
interface AccountSpan {
  start: number;
  end: number;
  /** As said ("GTB", "my Opay"). */
  said: string;
  /** The shop's accounts those words fit best: one when it is clear. */
  accounts: EngineAccount[];
}

interface ProductSpan {
  start: number;
  end: number;
  words: string[];
  cands: Candidate<EngineProduct>[];
  /** Came right after "sorry", "I mean"…: replaces the item said before. */
  correction: boolean;
}

interface PersonSpan {
  start: number;
  end: number;
  name: string;
  known: EnginePerson | null;
  knownSupplier: EnginePerson | null;
  correction: boolean;
}

interface ItemSpan {
  start: number;
  end: number;
  words: string[];
}

// ─── Small helpers ──────────────────────────────────────────────────────────

const has = (words: string[], phrase: string[]) => {
  outer: for (let i = 0; i + phrase.length <= words.length; i++) {
    for (let j = 0; j < phrase.length; j++) if (words[i + j] !== phrase[j]) continue outer;
    return i;
  }
  return -1;
};


/** Words between a cue and its number that don't break the link ("paid me 5000", "balance of 2k", "remain na 500"). */
const LINK = new Set(['me', 'him', 'her', 'them', 'us', 'of', 'is', 'was', 'na', 'be', 'the', 'a', 'about', 'around', 'only', 'just', 'like', 'am', 'e', 'he', 'she', 'it', 'still', 'already', 'don', 'dey', 'go', 'will', 'has', 'have', 'had', 'so', 'remaining', 'left', 'more', 'another', 'extra', 'additional', 'rest', 'with', 'by', 'in', 'to', 'for', 'over', 'up', 'out', 'me', 'that', 'this', 'one']);

const ADD_WORDS = new Set(['add', 'added', 'adding', 'adds']);

/** A measure said as one word: "500ml", "2kg", "1.5l". */
const MEASURE = /^(\d+(?:\.\d+)?)(ml|l|ltr|ltrs|litre|litres|liter|liters|g|gm|kg|kgs)$/;
const MEASURE_UNIT: Record<string, string> = { ml: 'ml', l: 'litre', ltr: 'litre', ltrs: 'litre', litre: 'litre', litres: 'litre', liter: 'litre', liters: 'litre', g: 'g', gm: 'g', kg: 'kg', kgs: 'kg' };

const BREAK_RUN = new Set(['to', 'from', 'for', 'at', 'on', 'by', 'with', 'and', 'plus', 'then', 'of', 'but', 'or', 'also', 'and', 'so', 'because', 'cos']);

/** Words after a name that make it the one who acted ("Ada bought", "Musa don pay", "Emeka owes"). */
function isActorVerb(w: string) {
  return TAKE_WORDS.has(w) || SALE_WORDS.has(w) || PAY_WORDS.has(w) || OWE_WORDS.has(w) || LOAN_WORDS.has(w) || REPAY_WORDS.has(w) || STOCK_WORDS.has(w) || w === 'wants' || w === 'want';
}
const ACTOR_GAP = new Set(['don', 'dey', 'has', 'have', 'had', 'just', 'go', 'will', 'also', 'still', 'e', 'she', 'he', 'they', 'then', 'came', 'come', 'to', 'and', 'already', 'did', 'didnt', 'never', 'no', 'not']);

// ─── Reading ────────────────────────────────────────────────────────────────

export function readUtterance(text: string, ctx: ReadContext): Reading {
  const elsewhere = notARecord(text);
  if (elsewhere) return { commands: [], unknown: [], source: 'local', notRecord: elsewhere };
  let toks = shorthandPairs(subtractions(tokenize(text)));
  const corrections = applyNumberCorrections(toks);
  toks = corrections.toks;
  const n = toks.length;
  const cls: Cls[] = new Array(n).fill('content');
  const w = (k: number) => toks[k]?.w ?? '';

  // Bank accounts and POS terminals ("transfer to my Opay", "Moniepoint POS", "First Bank").
  const accountSpans = findAccounts(toks, cls, ctx);
  for (const s of accountSpans) for (let k = s.start; k < s.end; k++) cls[k] = 'account';

  // Dates next: "Friday", "the 15th" are not names or quantities.
  const dates = findDates(toks, ctx.today).filter((d) => !accountSpans.some((a) => d.start < a.end && a.start < d.end));
  for (const d of dates) for (let k = d.start; k < d.end; k++) cls[k] = 'date';
  for (let k = 0; k < n; k++) if (cls[k] === 'content' && toks[k].num !== undefined) cls[k] = 'num';

  // Correction markers left in the text ("sorry", "I mean") before a name or product.
  const correctionAt = new Set<number>();
  for (let k = 0; k < n; k++) {
    for (const m of CORRECTION_MARKERS) {
      if (m.every((x, j) => w(k + j) === x)) {
        for (let j = 0; j < m.length; j++) cls[k + j] = 'filler';
        correctionAt.add(k + m.length);
      }
    }
    if (w(k) === 'no' && toks[k + 1]?.pause) {
      cls[k] = 'filler';
      correctionAt.add(k + 1);
    }
  }

  // Products: the longest names first, also across words speech-to-text split.
  const productSpans = findProducts(toks, cls, ctx, correctionAt);
  for (const s of productSpans) for (let k = s.start; k < s.end; k++) cls[k] = 'product';

  // Remaining words: fillers, small words, cue words, units.
  for (let k = 0; k < n; k++) {
    if (cls[k] !== 'content') continue;
    const x = w(k);
    if (FILLERS.has(x) && !TITLES.has(x)) cls[k] = 'filler';
    else if (PRONOUNS.has(x)) cls[k] = 'pron';
    else if (isCue(x)) cls[k] = 'cue';
    else if (x in UNIT_WORDS && isUnitPlace(toks, cls, k)) cls[k] = 'unit';
    else if (STOP.has(x) && !TITLES.has(x)) cls[k] = 'stop';
  }

  // People: known names anywhere, new names where a name belongs.
  const personSpans = findPeople(toks, cls, ctx, correctionAt);
  for (const s of personSpans) for (let k = s.start; k < s.end; k++) cls[k] = 'person';

  // Items not in the product list ("2 bags of cement"): words where an item belongs.
  const itemSpans = findUnknownItems(toks, cls);
  for (const s of itemSpans) for (let k = s.start; k < s.end; k++) cls[k] = 'item';

  const groups = splitEvents(toks, cls, productSpans, itemSpans, personSpans);
  const used = new Set<number>();
  const commands: Command[] = [];
  let lastPerson: PersonSpan | null = null;
  for (const g of groups) {
    const cmd = readGroup(g, toks, cls, productSpans, itemSpans, personSpans, accountSpans, dates, ctx, used, lastPerson);
    if (cmd) commands.push(cmd);
    const persons = personSpans.filter((p) => p.start >= g.start && p.end <= g.end);
    if (persons.length) lastPerson = persons[persons.length - 1];
  }

  const unknown: string[] = [];
  for (let k = 0; k < n; k++) {
    if (used.has(k)) continue;
    if (cls[k] === 'content' && !EXPENSE_WORDS[w(k)]) unknown.push(w(k));
  }
  return { commands, unknown, source: 'local' };
}

// ─── Not a record ───────────────────────────────────────────────────────────

const RECORD_VERBS = new Set([...SALE_WORDS, ...TAKE_WORDS, ...STOCK_WORDS, ...PAY_WORDS, ...SPEND_WORDS, ...REPAY_WORDS, ...LOAN_WORDS, 'owes', 'owe', 'owing', 'add', 'added', 'restock']);
const GREETING = new Set(['good', 'morning', 'afternoon', 'evening', 'night', 'hello', 'hi', 'hey', 'thank', 'thanks', 'you', 'how', 'are', 'ok', 'okay', 'bye', 'madam', 'sir', 'oga', 'please', 'abeg', 'o', 'oh', 'na', 'una', 'well', 'done', 'welcome']);
const DAMAGE = new Set(['broke', 'broken', 'break', 'breaks', 'spoil', 'spoilt', 'spoiled', 'spoiling', 'expired', 'expire', 'expires', 'damaged', 'stolen', 'steal', 'stole', 'missing', 'lost', 'rotten', 'rot', 'spilled', 'spilt', 'spill', 'leaked', 'leak', 'burst', 'cracked', 'crack', 'melted', 'wasted', 'condemned']);

/**
 * Things said to the assistant that are not shop records: greetings,
 * questions and reports, price changes, damaged or lost goods, stock counts,
 * deleting records, reminders, moving stock between branches, and money the
 * shop itself owes. Returns what to say instead (and where to do it), or null.
 */
function notARecord(text: string): string | null {
  const ws = normalizeText(text).split(' ').filter(Boolean);
  if (!ws.length) return null;
  const hasNumber = ws.some((x) => /\d/.test(x));
  const recordVerb = ws.some((x) => RECORD_VERBS.has(x));
  const near = (a: string[], b: string[], gap = 2) => ws.some((x, i) => a.includes(x) && ws.slice(i + 1, i + 2 + gap).some((y) => b.includes(y)));
  if (ws.every((x) => GREETING.has(x))) return "I'm ready. Tell me what happened in the shop: a sale, new stock, a debt, a payment or an expense.";
  if (/\?\s*$/.test(text.trim()) || ['how', 'what', 'show', 'tell', 'why', 'which'].includes(ws[0])) {
    return 'I can only record things, not answer questions. For totals and trends, open More, then Analytics.';
  }
  if (near(['change', 'changed', 'increase', 'increased', 'reduce', 'reduced', 'raise', 'lower', 'update', 'adjust', 'set', 'new', 'down', 'up', 'cut', 'slash'], ['price', 'prices']) && !ws.some((x) => SALE_WORDS.has(x) || ['add', 'added', 'bought', 'restock', 'restocked', 'supplied', 'delivered', 'received'].includes(x))) {
    return 'Price changes are made on the product: open the Stock tab, tap the product and edit its price.';
  }
  if (ws.some((x) => DAMAGE.has(x)) && !ws.some((x) => SALE_WORDS.has(x) || TAKE_WORDS.has(x) || PAY_WORDS.has(x) || SPEND_WORDS.has(x) || ['repair', 'fix', 'fixed', 'fixing'].includes(x))) {
    return 'Damaged, expired or lost goods have their own record: open More, then Damaged Goods.';
  }
  if ((ws[0] === 'count' || ws[0] === 'counted' || near(['we', 'i'], ['have', 'get', 'remain'], 0) || near(['stock'], ['count', 'take', 'taking'], 0)) && hasNumber && !recordVerb && (ws.includes('left') || ws.includes('remaining') || ws.includes('remain') || ws.includes('count') || ws.includes('counted') || ws.includes('have'))) {
    return 'Stock counts are done on the product: open the Stock tab, tap the product and adjust its stock.';
  }
  if (['delete', 'remove', 'undo', 'erase', 'reverse'].includes(ws[0]) || near(['delete', 'remove', 'undo', 'erase', 'reverse', 'cancel'], ['last', 'sale', 'record', 'entry', 'expense', 'debt', 'payment'], 1)) {
    return 'To remove a record, open it from Sales, Customer Debts or Expenses and delete it there.';
  }
  if (ws.some((x) => ['remind', 'reminder', 'reminders', 'notify', 'notification'].includes(x)) || near(['send', 'text'], ['message', 'sms', 'reminder'], 2)) {
    return "I can't send reminders by voice. To remind a customer, open More, then Customer Debts, and tap their name.";
  }
  if (ws.includes('branch') && ws.some((x) => ['move', 'moved', 'transfer', 'transferred', 'send', 'sent', 'take', 'took'].includes(x))) {
    return 'Moving stock between branches is done in More, then Branches, with Move stock.';
  }
  // The shop owes someone and no goods came in with it: "I owe my supplier 50k", "I go pay Musa wey I owe am".
  const goodsIn = ws.some((x) => STOCK_WORDS.has(x) || TAKE_WORDS.has(x) || ['add', 'added', 'restock', 'restocked'].includes(x));
  if (!goodsIn && ws.some((x, i) => ['owe', 'owes', 'owing'].includes(x) && ['i', 'we', 'me'].includes(ws[i - 1] ?? '') || (['owe', 'owing'].includes(x) && ['still', 'dey'].includes(ws[i - 1] ?? '') && ['i', 'we'].includes(ws[i - 2] ?? '')))) {
    return 'Money the shop owes a supplier is recorded with the purchase: open More, then Suppliers & Purchases, or add stock and say what is still owed.';
  }
  return null;
}

// ─── Arithmetic said aloud ──────────────────────────────────────────────────

const DIGIT_WORD = /^(one|two|three|four|five|six|seven|eight|nine)$/;
/**
 * "two five" said together at the end of a phrase is the "two-five" shorthand:
 * ₦2,500 (or ₦25,000). "two Coke, five Fanta" and "two five-litre" are not.
 */
function shorthandPairs(toks: Tok[]): Tok[] {
  const digit = (t?: Tok) => !!t && t.num !== undefined && !t.ordinal && !t.frac && !t.percent && DIGIT_WORD.test(t.said ?? '');
  const out: Tok[] = [];
  for (let k = 0; k < toks.length; k++) {
    const a = toks[k];
    const b = toks[k + 1];
    const after = toks[k + 2];
    const ends = !after || after.pause || ['naira', 'each', 'only', 'cash', 'transfer', 'pos'].includes(after.w);
    if (digit(a) && digit(b) && !b.pause && ends && !digit(toks[k - 1])) {
      const n = a.num! * 10 + b.num!;
      out.push({ ...a, i: out.length, num: n * 100, alts: [n * 1000], said: `${a.said} ${b.said}` });
      k++;
      continue;
    }
    out.push({ ...a, i: out.length });
  }
  return out;
}

/** "15000 minus 1000" → 14000 (an amount said as a sum). */
function subtractions(toks: Tok[]): Tok[] {
  const out: Tok[] = [];
  for (let k = 0; k < toks.length; k++) {
    const a = out[out.length - 1];
    const b = toks[k + 1];
    if (toks[k].w === 'minus' && a?.num !== undefined && b?.num !== undefined && a.num > b.num) {
      out[out.length - 1] = { ...a, num: a.num - b.num, alts: undefined, money: a.money || b.money };
      k++;
      continue;
    }
    out.push(toks[k]);
  }
  return out.map((t, i) => ({ ...t, i }));
}

// ─── Corrections said mid-sentence ──────────────────────────────────────────

/**
 * "sold 2 bags, sorry 3 bags" → 3 bags; "paid 2000 I mean 2500" → 2500;
 * "5 cartons no 6" → 6. The later number replaces the earlier one of the
 * same kind (money with money, count with count).
 */
function applyNumberCorrections(toks: Tok[]): { toks: Tok[]; changed: boolean } {
  let list = toks.slice();
  let changed = false;
  for (let guard = 0; guard < 6; guard++) {
    let did = false;
    for (let k = 0; k < list.length && !did; k++) {
      let len = 0;
      for (const m of CORRECTION_MARKERS) {
        if (m.every((x, j) => list[k + j]?.w === x) && m.length > len) len = m.length;
      }
      if (!len && list[k].w === 'no' && list[k + 1]?.num !== undefined && k > 0) len = 1;
      if (!len && list[k].w === 'not' && list[k + 1]?.num !== undefined && k > 0 && list[k - 1]?.num !== undefined) {
        // "3000 not 2000": the first number stays, the second goes.
        list = list.filter((_, j) => j !== k && j !== k + 1);
        did = changed = true;
        break;
      }
      if (!len) continue;
      let y = k + len;
      while (list[y] && (FILLERS.has(list[y].w) || list[y].w === 'it' || list[y].w === 'na' || list[y].w === 'be')) y++;
      const Y = list[y];
      if (!Y || Y.num === undefined || Y.ordinal) continue;
      // The earlier number of the same kind, in the same stretch of speech.
      const kindOf = (t: Tok, at: number) => (t.money || t.num! >= 50 || isMoneyCue(list[at - 1]?.w) ? 'money' : 'count');
      let x = -1;
      for (let j = k - 1; j >= 0 && j >= k - 8; j--) {
        if (list[j].num !== undefined && !list[j].ordinal && kindOf(list[j], j) === kindOf(Y, y)) {
          x = j;
          break;
        }
      }
      if (x < 0) {
        for (let j = k - 1; j >= 0 && j >= k - 4; j--) {
          if (list[j].num !== undefined && !list[j].ordinal) {
            x = j;
            break;
          }
        }
      }
      if (x < 0) continue;
      const X = list[x];
      const replaced: Tok = { ...X, num: Y.num, alts: Y.alts, money: X.money || Y.money, said: Y.said };
      const drop = new Set<number>();
      for (let j = k; j <= y; j++) drop.add(j);
      // "2 bags, sorry 3 cartons": the unit changes too.
      const unitAfterY = list[y + 1] && list[y + 1].w in UNIT_WORDS ? y + 1 : -1;
      const unitAfterX = list[x + 1] && list[x + 1].w in UNIT_WORDS ? x + 1 : -1;
      const next = list.map((t, j) => (j === x ? replaced : t));
      if (unitAfterY >= 0 && unitAfterX >= 0) {
        next[unitAfterX] = { ...list[unitAfterX], w: list[unitAfterY].w };
        drop.add(unitAfterY);
      }
      // "3 Coke, sorry 4 Coke": the words repeated after the new number go too.
      for (let j = 1; j <= 4; j++) {
        const a = list[x + j];
        const b = list[y + j];
        if (!a || !b || b.num !== undefined) break;
        if (j === 1 && unitAfterY >= 0) continue;
        if (a.w !== b.w) break;
        drop.add(y + j);
      }
      list = next.filter((_, j) => !drop.has(j));
      did = changed = true;
    }
    if (!did) break;
  }
  return { toks: list.map((t, i) => ({ ...t, i })), changed };
}

const isMoneyCue = (x: string | undefined) => !!x && (PAY_WORDS.has(x) || OWE_WORDS.has(x) || PRICE_WORDS.has(x) || TOTAL_WORDS.has(x) || DISCOUNT_WORDS.has(x) || SPEND_WORDS.has(x));

function isCue(x: string) {
  return (
    SALE_WORDS.has(x) || TAKE_WORDS.has(x) || STOCK_WORDS.has(x) || PAY_WORDS.has(x) || OWE_WORDS.has(x) || PRICE_WORDS.has(x) ||
    TOTAL_WORDS.has(x) || DISCOUNT_WORDS.has(x) || SPEND_WORDS.has(x) || LOAN_WORDS.has(x) || REPAY_WORDS.has(x) || DEBT_WORDS.has(x) ||
    CASH_WORDS.has(x) || TRANSFER_WORDS.has(x) || POS_WORDS.has(x) || x === 'later' || x === 'half' || x === 'ago' || x === 'back' ||
    x === 'naira' || x === 'except' || x === 'percent' || ADD_WORDS.has(x) || x === 'due' || x === 'supplier' || x === 'new' || x === 'rest' ||
    x === 'called' || x === 'named'
  );
}

/** A unit word counts as a unit next to a number, "a"/"one", or an item. */
function isUnitPlace(toks: Tok[], cls: Cls[], k: number) {
  const prev = toks[k - 1];
  const prev2 = toks[k - 2];
  if (prev && (prev.num !== undefined || ['a', 'an', 'one', 'per', 'each', 'every', 'by', 'the', 'half', 'which', 'what', 'how', 'many', 'in'].includes(prev.w))) return true;
  if (prev2 && prev2.num !== undefined && ['big', 'small', 'full', 'whole', 'more', 'extra'].includes(prev?.w ?? '')) return true;
  if (toks[k + 1]?.w === 'of') return true;
  if (cls[k - 1] === 'product' || cls[k + 1] === 'product') return true;
  return false;
}

// ─── Products ───────────────────────────────────────────────────────────────

/** What a token sounds like for name matching (numbers as said: "five alive", "7up"). */
const surface = (t: Tok) => (t.num !== undefined ? (t.said ?? t.w).replace(/ naira$/, '') : t.w);

function findProducts(toks: Tok[], cls: Cls[], ctx: ReadContext, correctionAt: Set<number>): ProductSpan[] {
  const n = toks.length;
  const found: (ProductSpan & { quality: number; exact: boolean })[] = [];
  const stem = (x: string) => (x.length > 3 && x.endsWith('s') && !x.endsWith('ss') ? x.slice(0, -1) : x);
  const nameWordSet = new Set(ctx.products.flatMap((p) => normalizeText(p.name).split(' ').flatMap((x) => [x, stem(x)])));
  const inNames = (x: string) => nameWordSet.has(x) || nameWordSet.has(stem(x));
  const compactNames = ctx.products.flatMap((p) => {
    const all = normalizeText(p.name).replace(/ /g, '');
    const core = nameWords(p.name).join('');
    return [all, core, ...nameWords(p.name)];
  });
  // Known people's full names ("Dangote Distributor", "Mama Tunde") are not products.
  const personLock = lockKnownNames(toks, [...ctx.customers, ...ctx.suppliers]);
  for (let start = 0; start < n; start++) {
    if (cls[start] === 'date' || cls[start] === 'filler') continue;
    for (let len = Math.min(6, n - start); len >= 1; len--) {
      const span = toks.slice(start, start + len);
      if (span.some((t, j) => cls[start + j] === 'date' || personLock.has(start + j) || (j > 0 && t.pause))) continue;
      const words = span.map(surface).join(' ').split(' ');
      // Words split by speech-to-text that join into a name ("a gbada", "7 up", "five alive").
      const compactSpan = words.join('');
      const joinedName = len > 1 && compactNames.some((c) => c === compactSpan || (compactSpan.length >= 5 && c.startsWith(compactSpan)));
      // A number is part of a name only when the name has it ("Five Alive", "7Up"), never a count.
      if (span.some((t) => t.num !== undefined && (t.money || (!joinedName && !surface(t).split(' ').every((x) => inNames(x)))))) continue;
      // Words that mean something else ("sold", "to", "paid") can be in a
      // name only when the product's name really has them ("Close Up", "Phone Case").
      // A number alone is a count, never a product ("five Fanta" is not Five Alive).
      if (span.every((t) => t.num !== undefined)) continue;
      const plain = span.every((t) => t.num === undefined && !isCue(t.w) && !STOP.has(t.w) && !PRONOUNS.has(t.w) && !FILLERS.has(t.w) && !(t.w in UNIT_WORDS));
      // "5 bottles of …", "a carton of …": units and small words are not a product
      // ("bottles of" is not Bottle Water), unless they are a product's whole name.
      const unitOnly = span.every((t) => t.w in UNIT_WORDS || STOP.has(t.w));
      if (unitOnly && !ctx.products.some((p) => normalizeText(p.name) === words.join(' '))) continue;
      const cands = productCandidates(words, ctx.products, ctx.aliases);
      if (!cands.length) continue;
      const top = cands[0];
      // A small word at either end ("of Cocacola", "Indomie and") belongs to the
      // sentence, not the name, unless the name itself starts or ends with it.
      const edge = (x: string, at: 'start' | 'end') => {
        if (!STOP.has(x) || joinedName) return false;
        const nameWordsOf = normalizeText(top.item.name).split(' ');
        return (at === 'start' ? nameWordsOf[0] : nameWordsOf[nameWordsOf.length - 1]) !== x;
      };
      if (len > 1 && (edge(words[0], 'start') || edge(words[words.length - 1], 'end'))) continue;
      const exact = joinedName || ((top.score >= 0.95 || top.covers >= 0.99) && words.every((x) => inNames(x) || x.length <= 1));
      if (!plain && !exact) continue;
      // An ordinary word that only resembles part of a name is not that product.
      if (!plain && !joinedName && span.some((t) => (isCue(t.w) || STOP.has(t.w) || PRONOUNS.has(t.w)) && !inNames(t.w))) continue;
      // "a gbada": a split word may start with "a"
      if (span[0].w === 'a' && len > 1 && !joinedName) continue;
      if (top.score < 0.78) continue;
      // A single short or common word must really match ("rice", not "ice").
      if (len === 1 && top.score < 0.85 && span[0].w.length <= 4) continue;
      // A running cost ("repair", "transport") is a product only if that is its whole name.
      if (len === 1 && EXPENSE_WORDS[span[0].w] && top.covers < 0.99) continue;
      // "Charge Alhaji Sani for …": the verb, not a product that sounds like it.
      if (len === 1 && top.covers < 0.99 && ['charge', 'charged'].includes(span[0].w)) continue;
      // "water bill", "light bill": a bill, not the product.
      if (len === 1 && top.covers < 0.99 && ['bill', 'bills', 'rate', 'rates'].includes(toks[start + 1]?.w ?? '')) continue;
      found.push({ start, end: start + len, words, cands, correction: correctionAt.has(start), quality: len * top.score + (exact ? 0.5 : 0) + top.covers * 0.3, exact });
    }
  }
  found.sort((a, b) => b.quality - a.quality);
  const taken = new Array(n).fill(false);
  const chosen: ProductSpan[] = [];
  for (const f of found) {
    let free = true;
    for (let k = f.start; k < f.end; k++) if (taken[k]) free = false;
    if (!free) continue;
    // A known customer's name is a person, not a product that merely resembles it ("Joy" the customer, "Joy Soap").
    if (f.end - f.start === 1 && f.cands[0].covers < 0.99 && isNameSlot(toks, f.start, f.end)) {
      const p = pickPerson(toks[f.start].w, ctx.customers);
      if (p.clear || p.options.length) continue;
    }
    for (let k = f.start; k < f.end; k++) taken[k] = true;
    chosen.push({ start: f.start, end: f.end, words: f.words, cands: f.cands, correction: f.correction });
  }
  chosen.sort((a, b) => a.start - b.start);
  // Names said only in part belong together ("Oraimo chargers" is one item, not
  // an Oraimo and a charger), and an unknown word just before such a name is
  // part of it ("Samsung phone" is not one of the phone products).
  const partial = (x: ProductSpan) => (x.cands[0]?.covers ?? 0) < 0.99;
  const merged: ProductSpan[] = [];
  for (const s of chosen) {
    const prev = merged[merged.length - 1];
    if (prev && prev.end === s.start && partial(prev) && partial(s) && !toks[s.start].pause) {
      const words = [...prev.words, ...s.words];
      merged[merged.length - 1] = { start: prev.start, end: s.end, words, cands: productCandidates(words, ctx.products, ctx.aliases), correction: prev.correction };
      continue;
    }
    merged.push(s);
  }
  const people = [...ctx.customers, ...ctx.suppliers];
  const plainWord = (t: Tok) =>
    t.num === undefined && !isCue(t.w) && !STOP.has(t.w) && !FILLERS.has(t.w) && !PRONOUNS.has(t.w) && !TITLES.has(t.w) && !(t.w in UNIT_WORDS) && !EXPENSE_WORDS[t.w] && !isKnownPersonWord(t.w, people);
  // "screen repair of his broken phone", "charging for her phone": the customer's
  // own thing that the service was for, not more goods.
  const POSSESSIVE = new Set(['his', 'her', 'their', 'my', 'your', 'im', 'hin', 'dem']);
  const ownThing = (s: ProductSpan) => {
    if (!partial(s)) return false;
    let k = s.start - 1;
    while (k >= 0 && s.start - k <= 2 && cls[k] === 'content' && !POSSESSIVE.has(toks[k].w)) k--;
    return k >= 1 && POSSESSIVE.has(toks[k].w) && ['of', 'for', 'on'].includes(toks[k - 1].w) && merged.some((o) => o !== s && o.end <= k - 1);
  };
  for (let i = merged.length - 1; i >= 0; i--) if (ownThing(merged[i])) merged.splice(i, 1);
  for (const s of merged) {
    if (!partial(s)) continue;
    let st = s.start;
    while (st > 0 && s.start - st < 2 && !toks[st].pause && cls[st - 1] === 'content' && !personLock.has(st - 1) && !merged.some((o) => o !== s && st - 1 >= o.start && st - 1 < o.end) && plainWord(toks[st - 1])) st--;
    if (st < s.start) {
      const words = [...toks.slice(st, s.start).map((t) => t.w), ...s.words];
      s.start = st;
      s.words = words;
      s.cands = productCandidates(words, ctx.products, ctx.aliases);
    }
  }
  return merged;
}

// ─── People ─────────────────────────────────────────────────────────────────

/** Words that spell out a known person's whole name (two words or more). */
function lockKnownNames(toks: Tok[], people: EnginePerson[]): Set<number> {
  const out = new Set<number>();
  for (const p of people) {
    const words = normalizeText(p.name).split(' ').filter(Boolean);
    if (words.length < 2) continue;
    for (let k = 0; k + words.length <= toks.length; k++) {
      if (words.every((x, j) => wordSim(toks[k + j].w, x) >= 0.86)) for (let j = 0; j < words.length; j++) out.add(k + j);
    }
  }
  return out;
}

/** Is there a verb right after (subject) or a "to/from/for" right before (object)? */
/** "… to stock", "… to goods": where goods go, not someone coming to stock. */
const GOODS_PLACE = new Set(['stock', 'goods', 'delivery', 'supplies', 'inventory']);

function isNameSlot(toks: Tok[], start: number, end: number): boolean {
  let k = end;
  while (toks[k] && ACTOR_GAP.has(toks[k].w)) k++;
  // "Emeka came to buy" is a name; "add bicycle to stock" is goods.
  if (toks[k] && isActorVerb(toks[k].w) && !(GOODS_PLACE.has(toks[k].w) && toks[k - 1]?.w === 'to')) return true;
  const before = toks[start - 1]?.w;
  if (before && ['to', 'for', 'from', 'customer', 'called', 'named', 'is', 'name', 'supplier', 'by', 'with', 'give', 'gave', 'lent', 'lend', 'loan'].includes(before)) {
    // "for 5000" is a price; "for Ada" is a person.
    return toks[start].num === undefined;
  }
  return false;
}

// ─── Accounts ───────────────────────────────────────────────────────────────

/** Words in account names that say what kind of account it is, not which one. */
const ACCOUNT_GENERIC = new Set(['bank', 'account', 'acct', 'acc', 'pos', 'terminal', 'machine', 'card', 'my', 'our', 'the', 'plc', 'ltd', 'limited', 'mfb', 'microfinance', 'business', 'shop', 'store', 'main', 'current', 'savings', 'personal', 'and', 'of', 'mobile', 'money', 'wallet', 'app']);
/** Words before a name that make it the account paid into ("into my GTB", "via Opay"). */
const ACCOUNT_BEFORE = new Set(['into', 'via', 'through', 'my', 'our']);
/** "paid to / with / in Zenith", after a payment word. */
const ACCOUNT_PREP = new Set(['to', 'with', 'in', 'using', 'on', 'for', 'na']);
/** Money moving, before "to Zenith" ("sent it to", "it went to", "paid with"). */
const ACCOUNT_MOVE = new Set(['paid', 'pay', 'pays', 'paying', 'sent', 'send', 'sends', 'went', 'go', 'entered', 'enter', 'received', 'receive', 'credited', 'deposited', 'deposit', 'put', 'drop', 'dropped']);

/**
 * The shop's accounts named in the sentence. A full name ("First Bank") always
 * counts. One distinctive word ("Opay", "GTB", "Zenith") counts when it is a
 * payment app's name, or sits next to payment words ("transfer to Zenith",
 * "into my Access", "Moniepoint POS", "Zenith account"), so a word like
 * "first" or "access" said in passing is not taken for an account.
 */
function findAccounts(toks: Tok[], cls: Cls[], ctx: ReadContext): AccountSpan[] {
  const accounts = ctx.accounts ?? [];
  if (!accounts.length) return [];
  const n = toks.length;
  // Number words count too: "First Bank".
  const free = (k: number) => k >= 0 && k < n && cls[k] !== 'date' && cls[k] !== 'filler' && /^[a-z]+$/.test(toks[k].w);
  const same = (said: string, name: string) =>
    said === name || wordSim(said, name) >= 0.88 || (said.length >= 3 && name.length > said.length && name.startsWith(said) && /^[a-z]+$/.test(said) && !ACCOUNT_GENERIC.has(said));
  /** How many tokens from k say this word: one, or two run together ("gt bank", "palm pay"). */
  const spell = (k: number, word: string) => (free(k) && same(toks[k].w, word) ? 1 : free(k) && free(k + 1) && same(toks[k].w + toks[k + 1].w, word) ? 2 : 0);
  const payWord = (k: number) => k >= 0 && k < n && (TRANSFER_WORDS.has(toks[k].w) || POS_WORDS.has(toks[k].w));
  const moveWord = (k: number) => k >= 0 && k < n && (payWord(k) || ACCOUNT_MOVE.has(toks[k].w));
  const kindWord = (k: number) => free(k) && ACCOUNT_GENERIC.has(toks[k].w) && !['my', 'our', 'the', 'and', 'of'].includes(toks[k].w);
  /**
   * Whether words at start..end are said as an account: the words themselves say so
   * ("First Bank", "Moniepoint POS", "Opay"), or what is around them does ("into Zenith",
   * "transfer to Zenith", "paid with Zenith", "it went to Access"). A bare "first" or a
   * customer's name never becomes an account.
   */
  const saidAsAccount = (start: number, end: number) => {
    for (let j = start; j < end; j++) if (payWord(j) || kindWord(j)) return true;
    let p = start - 1;
    if (ACCOUNT_BEFORE.has(toks[p]?.w ?? '')) return true;
    if (['my', 'our', 'the'].includes(toks[p]?.w ?? '')) p--;
    if (ACCOUNT_PREP.has(toks[p]?.w ?? '') && (moveWord(p - 1) || moveWord(p - 2) || moveWord(p - 3))) return true;
    // A part of a payment sent there: "paid 12000 cash and 12000 to GTB".
    const amount = toks[p - 1];
    if (['to', 'into', 'in', 'na'].includes(toks[p]?.w ?? '') && amount?.num !== undefined && (amount.money || amount.num >= 50) && toks.slice(0, p - 1).some((t) => CASH_WORDS.has(t.w) || PAY_WORDS.has(t.w) || TRANSFER_WORDS.has(t.w))) return true;
    // "transfer, Zenith" / "Zenith transfer" (not "on the first, transfer").
    return payWord(start - 1) || (payWord(end) && !toks[end].pause);
  };
  const found: (AccountSpan & { score: number })[] = [];
  for (const account of accounts) {
    const all = normalizeText(account.name).split(' ').filter((x) => x && !/^\d+$/.test(x));
    const distinctive = all.filter((x) => !ACCOUNT_GENERIC.has(x) && x.length >= 2);
    if (!distinctive.length) continue;
    /** Name words said in the span: more of them is a closer fit ("Zenith shop" over "Zenith personal"). */
    const fitOf = (from: number, to: number) => toks.slice(from, to).filter((t) => all.some((x) => same(t.w, x))).length;
    for (let k = 0; k < n; k++) {
      // The whole name, kind words included ("First Bank", "Moniepoint POS").
      let at = k;
      for (const word of all) {
        const used = spell(at, word);
        if (!used) {
          at = -1;
          break;
        }
        at += used;
      }
      if (at > k && saidAsAccount(k, at)) {
        found.push({ start: k, end: at, said: toks.slice(k, at).map((t) => t.w).join(' '), accounts: [account], score: 100 + all.length });
        continue;
      }
      // Its distinctive words in order ("GTB" for "GTBank", "Zenith" for "Zenith Bank"), with kind words after.
      at = k;
      for (const word of distinctive) {
        const used = spell(at, word);
        if (!used) break;
        at += used;
      }
      if (at === k) continue;
      let end = at;
      while (end < at + 2 && kindWord(end)) end++;
      if (!saidAsAccount(k, end)) continue;
      found.push({ start: k, end, said: toks.slice(k, end).map((t) => t.w).join(' '), accounts: [account], score: fitOf(k, end) });
    }
  }
  // The same words fitting several accounts equally well: kept together (the card asks which).
  const spans: (AccountSpan & { score: number })[] = [];
  for (const f of found.sort((a, b) => b.score - a.score || b.end - b.start - (a.end - a.start))) {
    const twin = spans.find((x) => x.start === f.start && x.end === f.end);
    if (twin) {
      if (f.score === twin.score && !twin.accounts.includes(f.accounts[0])) twin.accounts.push(f.accounts[0]);
      continue;
    }
    if (spans.some((x) => f.start < x.end && x.start < f.end)) continue;
    spans.push({ ...f, accounts: [...f.accounts] });
  }
  return spans.sort((a, b) => a.start - b.start).map((x) => ({ start: x.start, end: x.end, said: x.said, accounts: x.accounts }));
}

function findPeople(toks: Tok[], cls: Cls[], ctx: ReadContext, correctionAt: Set<number>): PersonSpan[] {
  const out: PersonSpan[] = [];
  const n = toks.length;
  let k = 0;
  while (k < n) {
    if (!(cls[k] === 'content' || (TITLES.has(toks[k].w) && cls[k] !== 'product'))) {
      k++;
      continue;
    }
    // A run of name words (titles allowed): "mama tunde", "ada okafor", "alhaji sani"
    let e = k;
    while (e < n && e - k < 4 && (cls[e] === 'content' || TITLES.has(toks[e].w)) && !(e > k && toks[e].pause) && !BREAK_RUN.has(toks[e].w)) e++;
    if (e === k) {
      k++;
      continue;
    }
    const words = toks.slice(k, e).map((t) => t.w);
    // Only a title ("oga", "madam") is not a name.
    if (words.every((x) => TITLES.has(x))) {
      // "Alhaji bought …": a title alone is a name only if it is one known person's.
      const pick = pickPerson(words.join(' '), ctx.customers);
      if (pick.clear) out.push({ start: k, end: e, name: words.join(' '), known: pick.clear, knownSupplier: null, correction: correctionAt.has(k) });
      k = e;
      continue;
    }
    // Try the longest known name inside the run first.
    let matched = false;
    for (let len = e - k; len >= 1 && !matched; len--) {
      for (let s = k; s + len <= e && !matched; s++) {
        const said = toks.slice(s, s + len).map((t) => t.w).join(' ');
        const c = pickPerson(said, ctx.customers);
        const sup = pickPerson(said, ctx.suppliers);
        if (c.clear || c.options.length || sup.clear || sup.options.length) {
          // A first name alone that also fits other words of the run: take the whole run.
          out.push({
            start: s,
            end: s + len,
            name: said,
            known: c.clear,
            knownSupplier: sup.clear,
            correction: correctionAt.has(s),
          });
          matched = true;
          // Words of the run left before a known name ("customer", "my guy") are not names.
        }
      }
    }
    // Running costs ("transport 1,500", "fuel") and what money was for ("gas money") are not names.
    if (!matched && (words.some((x) => EXPENSE_WORDS[x]) || ['money', 'bill', 'fee', 'fees'].includes(toks[e]?.w ?? ''))) {
      k = e;
      continue;
    }
    if (!matched && isNameSlot(toks, k, e)) {
      out.push({ start: k, end: e, name: words.join(' '), known: null, knownSupplier: null, correction: correctionAt.has(k) });
    } else if (!matched && e < n && toks[e].pause && e - k <= 3 && has(toks.slice(e, e + 4).map((t) => t.w), ['new', 'customer']) >= 0) {
      // "Kemi, a new customer, owes me …"
      out.push({ start: k, end: e, name: words.join(' '), known: null, knownSupplier: null, correction: false });
    } else if (!matched && k === 0 && e < n && (toks[e].num !== undefined || cls[e] === 'product') && e - k <= 3) {
      // "Emeka, 2 bags of rice": a name said first, then the goods.
      out.push({ start: k, end: e, name: words.join(' '), known: null, knownSupplier: null, correction: false });
    }
    k = e;
  }
  return out;
}

// ─── Items not in the product list ──────────────────────────────────────────

/** "2 bags of cement", "10 cartons of Hollandia": the words after a count and unit. */
/** Words goods are named right after: "sold bicycle", "add sugar to stock", "restock a bicycle". */
const GOODS_VERBS = new Set([
  ...SALE_WORDS, 'add', 'added', 'adding', 'adds', 'restock', 'restocked', 'restocking', 'restocks', 'stocked', 'received', 'receive',
  'bought', 'buy', 'buys', 'purchased', 'purchase', 'supplied', 'delivered',
]);
/** Words between such a verb and the goods: "a", "some", "new product". */
const BEFORE_GOODS = new Set(['a', 'an', 'the', 'some', 'new', 'more', 'extra', 'fresh', 'product', 'item', 'one', 'my']);
/** Not goods, though said after "collected", "received": money and debts. */
const NOT_GOODS = new Set(['money', 'cash', 'payment', 'payments', 'balance', 'debt', 'change', 'credit', 'transfer', 'deposit']);

function findUnknownItems(toks: Tok[], cls: Cls[]): ItemSpan[] {
  const out: ItemSpan[] = [];
  const n = toks.length;
  // Words only: a measure ("500ml of groundnut oil") is read with the goods after it.
  const nameLike = (k: number) => cls[k] === 'content' && /^[a-z]+$/.test(toks[k].w) && !EXPENSE_WORDS[toks[k].w] && !NOT_GOODS.has(toks[k].w) && !TITLES.has(toks[k].w);
  for (let k = 0; k < n; k++) {
    // Goods named without a count, right after the verb: "add bicycle to stock", "I sold a bicycle".
    if (GOODS_VERBS.has(toks[k].w) && cls[k] === 'cue') {
      let s = k + 1;
      while (s < n && !toks[s].pause && (BEFORE_GOODS.has(toks[s].w) || cls[s] === 'unit') && cls[s] !== 'num') s++;
      let e = s;
      while (e < n && e - s < 3 && nameLike(e) && !(e > s && toks[e].pause)) e++;
      // "Sold Chinedu 2 bags of rice", "Sold Chinedu rice": a new name, then the goods.
      const goodsAfter = cls[e] === 'product' || (toks[e]?.num !== undefined && ['unit', 'product', 'content'].includes(cls[e + 1] ?? ''));
      if (e > s && !goodsAfter && !out.some((o) => s < o.end && o.start < e)) {
        out.push({ start: s, end: e, words: toks.slice(s, e).map((t) => t.w) });
        continue;
      }
    }
    if (cls[k] !== 'num' && !(['a', 'an'].includes(toks[k].w) && cls[k + 1] === 'unit')) continue;
    if (toks[k].money) continue;
    let s = k + 1;
    while (s < n && (cls[s] === 'unit' || toks[s].w === 'of' || ['big', 'small', 'new', 'more', 'extra', 'the'].includes(toks[s].w))) s++;
    if (toks[s]?.pause && s === k + 1) continue; // "7500, due …": a new phrase, not what was counted
    let e = s;
    while (e < n && e - s < 4 && cls[e] === 'content' && !(e > s && toks[e].pause) && !EXPENSE_WORDS[toks[e].w]) e++;
    if (e > s) out.push({ start: s, end: e, words: toks.slice(s, e).map((t) => t.w) });
  }
  return out;
}

// ─── Events in one sentence ─────────────────────────────────────────────────

interface Group {
  start: number;
  end: number;
  action: VoiceAction | null;
}

/** What kind of event a stretch of words describes, if the words say so clearly. */
function strongAction(toks: Tok[], cls: Cls[], start: number, end: number, products: ProductSpan[], items: ItemSpan[], people: PersonSpan[]): VoiceAction | null {
  const words = toks.slice(start, end).map((t) => t.w);
  const hasGoods = products.some((p) => p.start >= start && p.end <= end) || items.some((p) => p.start >= start && p.end <= end);
  const hasMoney = toks.slice(start, end).some((t) => t.num !== undefined && (t.money || t.num >= 50));
  const firstPersonBefore = (k: number) => {
    for (let j = k - 1; j >= start && j >= k - 4; j--) {
      if (FIRST_PERSON.has(toks[j].w)) return true;
      if (cls[j] === 'person' || ['he', 'she', 'they', 'customer', 'e', 'im', 'dem'].includes(toks[j].w)) return false;
    }
    return null;
  };
  const someoneBefore = (k: number) => {
    for (let j = k - 1; j >= start && j >= k - 5; j--) {
      if (FIRST_PERSON.has(toks[j].w)) return false;
      if (cls[j] === 'person' || ['he', 'she', 'they', 'customer', 'customers', 'e', 'im', 'dem', 'somebody', 'someone', 'buyer', 'woman', 'man', 'lady', 'guy'].includes(toks[j].w)) return true;
    }
    // A name said at the very start of the sentence ("Wellington bought …")
    return people.some((p) => p.end <= k && p.start <= start + 1);
  };
  const expenseHere = toks.slice(start, end).some((t, j) => EXPENSE_WORDS[t.w] && cls[start + j] !== 'product' && cls[start + j] !== 'person' && cls[start + j] !== 'account') ||
    has(words, ['light', 'bill']) >= 0 || has(words, ['water', 'bill']) >= 0;
  const supplierAfterFrom = toks.slice(start, end).some((t, j) => t.w === 'from' && (cls[start + j + 1] === 'person' || cls[start + j + 1] === 'content'));

  if (words.some((x) => SPEND_WORDS.has(x)) && !hasGoods) return 'expense';
  // "pay keke 1,000", "gave the carrier 500": money for running the shop.
  if (expenseHere && !hasGoods && words.some((x) => PAY_WORDS.has(x)) && !people.some((p) => p.start >= start && p.end <= end)) return 'expense';
  // "I paid the supplier 46,000 for 20 Peak milk": goods bought for the shop.
  if (hasGoods && !words.some((x) => SALE_WORDS.has(x)) && (words.includes('supplier') || people.some((p) => p.start >= start && p.end <= end && p.knownSupplier && !p.known))) return 'add_stock';
  // "Chidi bring money for him debt"
  if (!hasGoods && futurePayAt(toks, start, end) < 0 && words.some((x) => ['bring', 'brings', 'bringing'].includes(x)) && words.some((x) => ['debt', 'debts', 'balance', 'owe', 'owes', 'owing'].includes(x))) return 'debt_payment';
  // "10 cartons of Indomie that came in today"
  if (hasGoods && (has(words, ['came', 'in']) >= 0 || has(words, ['come', 'in']) >= 0 || has(words, ['brought', 'in']) >= 0 || has(words, ['enter', 'shop']) >= 0)) return 'add_stock';
  // "Payment from Chidi Eze, 12,000"
  if (!hasGoods && (has(words, ['payment', 'from']) >= 0 || has(words, ['received', 'from']) >= 0 || (has(words, ['collected', 'from']) >= 0 && has(words, ['from', 'me']) < 0))) return 'debt_payment';
  // "I collected twelve thousand naira from Chidi for the money he was owing me"
  const takenFrom = words.findIndex((x, i) => ['collected', 'received', 'collect', 'receive', 'got', 'took'].includes(x) && FIRST_PERSON.has(words[i - 1] ?? '') && words.slice(i + 1, i + 6).includes('from'));
  if (!hasGoods && hasMoney && takenFrom >= 0 && has(words, ['from', 'me']) < 0 && people.some((p) => p.start >= start && p.end <= end)) return 'debt_payment';
  // "Mama Ngozi go pay me 6,000 on the 15th": she owes it now (no goods, nothing owed before said).
  if (!hasGoods && hasMoney && futurePayAt(toks, start, end) >= 0 && !words.some((x) => ['debt', 'debts', 'balance', 'rest', 'remaining', 'arrears', 'old'].includes(x))) return 'new_debt';
  // "Charge Alhaji Sani for one bag of beans": goods given now, paid for later.
  if (hasGoods && words.some((x) => x === 'charge' || x === 'charged') && people.some((p) => p.start >= start && p.end <= end)) return 'sale';
  // "Add 5 HP chargers", "New product: …", "New stock: …"
  const nobody = !people.some((p) => p.start >= start && p.end <= end);
  if (hasGoods && nobody && (words.some((x) => ADD_WORDS.has(x)) || has(words, ['new', 'product']) >= 0 || has(words, ['new', 'stock']) >= 0 || has(words, ['new', 'goods']) >= 0)) return 'add_stock';
  if ((words.some((x) => REPAY_WORDS.has(x)) || has(words, ['paid', 'back']) >= 0 || has(words, ['pay', 'back']) >= 0) && futurePayAt(toks, start, end) < 0) {
    if (!hasGoods) return 'debt_payment';
  }
  if (!hasGoods && words.some((x) => PAY_WORDS.has(x)) && words.some((x) => ['debt', 'debts', 'balance', 'owe', 'owes', 'owing', 'old', 'arrears', 'outstanding'].includes(x))) {
    // "she paid her old debt 2000", "Musa paid 3000 of what he owes"
    const payIdx = words.findIndex((x) => PAY_WORDS.has(x));
    const oweIdx = words.findIndex((x) => ['debt', 'debts', 'owe', 'owes', 'owing', 'old', 'arrears', 'outstanding'].includes(x));
    if (oweIdx > payIdx || words.includes('debt') || words.includes('old')) return 'debt_payment';
  }
  for (let k = start; k < end; k++) {
    const x = toks[k].w;
    if (cls[k] !== 'cue') continue;
    if (SALE_WORDS.has(x)) {
      // "I sell" / "sold to" / "sale": goods went out.
      if (x === 'sales' && !hasGoods) continue;
      return 'sale';
    }
    if (['restock', 'restocked', 'restocking', 'restocks', 'stocked', 'supplied', 'supply', 'delivered', 'deliver', 'arrived', 'arrive', 'replenished', 'refilled', 'loaded'].includes(x)) return 'add_stock';
    if (x === 'stock' && (words.includes('new') || words.includes('add') || words.includes('added') || hasGoods)) return 'add_stock';
    if ((x === 'brought' || x === 'bring' || x === 'received' || x === 'receive') && hasGoods) return 'add_stock';
    if ((x === 'brought' || x === 'received' || x === 'receive') && !hasGoods && hasMoney) return 'debt_payment';
    if (x === 'came' && words.includes('in')) return 'add_stock';
    if (TAKE_WORDS.has(x)) {
      const fp = firstPersonBefore(k);
      if (expenseHere && !hasGoods) return 'expense';
      if (fp === true) return hasGoods || supplierAfterFrom ? 'add_stock' : expenseHere ? 'expense' : hasGoods ? 'add_stock' : null;
      if (someoneBefore(k)) {
        // "Ada collected 5000 on credit": money, no goods → a loan
        if (!hasGoods && hasMoney && (words.includes('credit') || words.includes('loan') || words.includes('borrow') || has(words, ['from', 'me']) >= 0)) return 'new_debt';
        return 'sale';
      }
      if (fp === null && (supplierAfterFrom || words.includes('supplier'))) return 'add_stock';
      if (fp === null && k === start && hasGoods) return 'add_stock'; // "Bought 20 cartons of Indomie"
    }
    if (LOAN_WORDS.has(x) && x !== 'credit' && !hasGoods) return 'new_debt';
  }
  if (!hasGoods) {
    if (has(words, ['owes', 'me']) >= 0 || has(words, ['owe', 'me']) >= 0 || has(words, ['owing', 'me']) >= 0) return 'new_debt';
    if (words.includes('credit') && hasMoney && (words.includes('collected') || words.includes('took') || words.includes('collect') || words.includes('take'))) return 'new_debt';
  }
  return null;
}

/**
 * One sentence can hold several events ("sold 2 Coke and spent 500 on
 * transport"). It is split where a new kind of event clearly starts, after
 * "and", "then" or a pause; payment words inside a sale stay with the sale.
 */
function splitEvents(toks: Tok[], cls: Cls[], products: ProductSpan[], items: ItemSpan[], people: PersonSpan[]): Group[] {
  const n = toks.length;
  const bounds = [0];
  for (let k = 1; k < n; k++) {
    if (toks[k].pause || ['and', 'then', 'also', 'plus', 'after', 'later'].includes(toks[k].w)) {
      if (cls[k] === 'product' && cls[k - 1] === 'product') continue;
      bounds.push(k);
    }
  }
  bounds.push(n);
  const chunks: Group[] = [];
  for (let b = 0; b + 1 < bounds.length; b++) {
    const start = bounds[b];
    const end = bounds[b + 1];
    if (end <= start) continue;
    chunks.push({ start, end, action: strongAction(toks, cls, start, end, products, items, people) });
  }
  const groups: Group[] = [];
  for (const c of chunks) {
    const cur = groups[groups.length - 1];
    if (!cur) {
      groups.push({ ...c });
      continue;
    }
    const chunkHasGoods = products.some((p) => p.start >= c.start && p.end <= c.end) || items.some((p) => p.start >= c.start && p.end <= c.end);
    const inRange = (g: { start: number; end: number }) => (p: { start: number; end: number }) => p.start >= g.start && p.end <= g.end;
    // "sold HP charger to Wellington and Dell charger to Emeka": a second sale to someone else.
    const anotherOfSame =
      c.action === null &&
      cur.action !== null &&
      chunkHasGoods &&
      people.some(inRange(c)) &&
      people.some(inRange(cur)) &&
      (products.some(inRange(cur)) || items.some(inRange(cur)));
    if (anotherOfSame) {
      groups.push({ ...c, action: cur.action });
      continue;
    }
    // "I sold 3 Coke, also Musa owes me 1k": "also" + someone + their own verb is another event.
    const startsAlso = ['also', 'plus'].includes(toks[c.start].w) || (toks[c.start].w === 'and' && toks[c.start + 1]?.w === 'also');
    if (startsAlso && c.action !== null && c.action !== cur.action && people.some(inRange(c)) && !people.some(inRange(cur))) {
      groups.push({ ...c });
      continue;
    }
    // "Spent 1,000 on okada and 500 on pure water": a second amount spent on something else.
    const moneyIn = (g: { start: number; end: number }) => toks.slice(g.start, g.end).some((t) => t.num !== undefined && (t.money || t.num >= 10));
    if (cur.action === 'expense' && c.action === null && moneyIn(cur) && moneyIn(c) && toks.slice(c.start, c.end).some((t) => t.w === 'on' || t.w === 'for')) {
      groups.push({ ...c, action: 'expense' });
      continue;
    }
    // "Chidi paid 3000 and Blessing paid 1000": someone else doing their own thing.
    const chunkPerson = people.find(inRange(c));
    const curPerson = people.filter(inRange(cur)).pop();
    const chunkWords = toks.slice(c.start, c.end);
    const ownEvent =
      !!chunkPerson &&
      !!curPerson &&
      normalizeText(chunkPerson.known?.name ?? chunkPerson.name) !== normalizeText(curPerson.known?.name ?? curPerson.name) &&
      chunkWords.some((t) => isActorVerb(t.w)) &&
      (chunkHasGoods || chunkWords.some((t) => t.num !== undefined && (t.money || t.num >= 50)));
    if (ownEvent) {
      groups.push({ ...c });
      continue;
    }
    // A stretch with no clear verb still says something: "Mama Tunde paid 2000" is a payment.
    const curAction = cur.action ?? weakAction(cur);
    const separate =
      c.action !== null &&
      curAction !== null &&
      c.action !== curAction &&
      // a payment or debt word inside a sale is part of the sale ("and owes 1000")
      !(cur.action === 'sale' && (c.action === 'new_debt') && !chunkHasGoods) &&
      !(cur.action === 'add_stock' && (c.action === 'debt_payment' || c.action === 'new_debt') && !chunkHasGoods && !hasDebtWord(toks, c)) &&
      // "…, selling 500", "I will sell 4000": the new selling price of the goods that came in
      !(cur.action === 'add_stock' && c.action === 'sale' && !chunkHasGoods);
    if (separate) {
      if (!cur.action) cur.action = curAction;
      groups.push({ ...c });
    }
    else {
      cur.end = c.end;
      // "New product: 20 Oraimo chargers": the words that say what happened may come before a pause.
      const curHadGoods = products.some(inRange(cur)) || items.some(inRange(cur));
      const moneyOnly = !chunkHasGoods && (c.action === 'new_debt' || c.action === 'debt_payment');
      if (!cur.action) cur.action = strongAction(toks, cls, cur.start, cur.end, products, items, people) ?? (curHadGoods && moneyOnly ? 'sale' : c.action);
    }
  }
  return groups;

  function weakAction(g: Group): VoiceAction | null {
    const inG = (p: { start: number; end: number }) => p.start >= g.start && p.end <= g.end;
    if (products.some(inG) || items.some(inG) || !people.some(inG)) return null;
    const ws = toks.slice(g.start, g.end);
    if (!ws.some((t) => t.num !== undefined && (t.money || t.num >= 50))) return null;
    if (ws.some((t) => PAY_WORDS.has(t.w))) return 'debt_payment';
    if (ws.some((t) => OWE_WORDS.has(t.w))) return 'new_debt';
    return null;
  }
}

const hasDebtWord = (toks: Tok[], g: { start: number; end: number }) => toks.slice(g.start, g.end).some((t) => ['debt', 'old', 'back', 'arrears'].includes(t.w));

// ─── One event → one command ────────────────────────────────────────────────

function readGroup(
  g: Group,
  toks: Tok[],
  cls: Cls[],
  allProducts: ProductSpan[],
  allItems: ItemSpan[],
  allPeople: PersonSpan[],
  allAccounts: AccountSpan[],
  dates: FoundDate[],
  ctx: ReadContext,
  used: Set<number>,
  lastPerson: PersonSpan | null,
): Command | null {
  const products = allProducts.filter((p) => p.start >= g.start && p.end <= g.end);
  const unknownItems = allItems.filter((p) => p.start >= g.start && p.end <= g.end);
  const people = allPeople.filter((p) => p.start >= g.start && p.end <= g.end);
  const words = toks.slice(g.start, g.end).map((t) => t.w);
  const cmd = emptyCommand();
  const mark = (k: number) => used.add(k);
  const inGroup = (k: number) => k >= g.start && k < g.end;
  for (let k = g.start; k < g.end; k++) if (cls[k] !== 'content' && cls[k] !== 'num' && cls[k] !== 'item') mark(k);

  // ── What happened ────────────────────────────────────────────────────────
  let action = g.action;
  const hasGoods = products.length > 0 || unknownItems.length > 0;
  const nums = toks.slice(g.start, g.end).filter((t) => cls[t.i] === 'num');
  const hasMoney = nums.some((t) => t.money || t.num! >= 50);
  // "bank" in "First Bank" is the account paid into, not bank charges.
  const expenseWord = toks.slice(g.start, g.end).find((t) => EXPENSE_WORDS[t.w] && cls[t.i] !== 'product' && cls[t.i] !== 'person' && cls[t.i] !== 'account');
  const payWord = words.some((x) => PAY_WORDS.has(x));
  const personSaid = people.length > 0;
  const debtorNamed = people.some((p) => isDebtor(p, ctx));
  if (!action) {
    if (hasGoods) action = 'sale';
    else if (expenseWord && hasMoney) action = 'expense';
    else if (expenseWord && (payWord || words.some((x) => TAKE_WORDS.has(x)))) action = 'expense';
    else if (personSaid && payWord && (debtorNamed || hasMoney)) action = debtorNamed ? 'debt_payment' : 'debt_payment';
    else if (personSaid && words.some((x) => OWE_WORDS.has(x))) action = 'new_debt';
    else if (expenseWord) action = 'expense';
  }
  if (action === 'sale' && !hasGoods && expenseWord) action = 'expense';
  // "Ada paid 2000" with no goods, and Ada owes: a payment, not a sale.
  if (action === 'sale' && !hasGoods && personSaid && payWord) action = 'debt_payment';
  cmd.action = action;

  // ── Dates ────────────────────────────────────────────────────────────────
  for (const d of dates.filter((x) => x.start >= g.start && x.end <= g.end)) {
    const before = toks.slice(Math.max(g.start, d.start - 4), d.start).map((t) => t.w);
    const dueCue = before.some((x) => ['by', 'before', 'till', 'until', 'latest', 'due', 'pay', 'paying', 'bring', 'return', 'promise', 'promised', 'will', 'go', 'balance', 'complete', 'remaining', 'rest', 'later', 'settle', 'clear'].includes(x));
    const dueSense = d.sense === 'future' || (d.sense === 'either' && dueCue);
    if (dueSense && (action === 'sale' || action === 'new_debt' || action === 'add_stock')) cmd.dueDate = d.sense === 'either' ? d.futureIso ?? d.iso : d.iso;
    else if (d.iso !== ctx.today || d.sense === 'past') cmd.date = d.iso === ctx.today ? null : d.iso;
    for (let k = d.start; k < d.end; k++) mark(k);
  }

  // ── Payment method ───────────────────────────────────────────────────────
  const said = (set: Set<string>) => toks.slice(g.start, g.end).some((t) => set.has(t.w) && cls[t.i] === 'cue');
  const cash = said(CASH_WORDS);
  const transfer = said(TRANSFER_WORDS);
  const pos = said(POS_WORDS);
  if ([cash, transfer, pos].filter(Boolean).length >= 2 && (cash || transfer)) cmd.method = 'mixed';
  else if (transfer) cmd.method = 'transfer';
  else if (pos) cmd.method = 'pos';
  else if (cash) cmd.method = 'cash';

  // The account paid into: "transfer to Opay", "into my GTB", "Moniepoint POS".
  // Naming one says how it was paid when nothing else did; with cash too, it is a split.
  const account = allAccounts.find((a) => a.start >= g.start && a.end <= g.end);
  if (account) {
    const posOnly = account.accounts.every((a) => a.channel === 'pos');
    if (!cmd.method) cmd.method = posOnly ? 'pos' : 'transfer';
    else if (cmd.method === 'cash') cmd.method = 'mixed';
    // Words that fit two accounts ("Opay" and "Opay POS"): the one that takes this payment.
    const taking = account.accounts.length > 1 ? account.accounts.filter((a) => (cmd.method === 'pos' ? a.channel !== 'transfer' : a.channel !== 'pos')) : account.accounts;
    cmd.account = account.said;
    cmd.accountId = taking.length === 1 ? taking[0].id : null;
  }

  // ── Paid in full / on credit / half ─────────────────────────────────────
  const fullAt = FULL_PHRASES.map((p) => has(words, p)).filter((i) => i >= 0);
  const creditAt = CREDIT_PHRASES.map((p) => has(words, p)).filter((i) => i >= 0);
  if (creditAt.length) cmd.credit = true;
  if (fullAt.length) cmd.paidInFull = true;

  // ── People ───────────────────────────────────────────────────────────────
  if (action === 'add_stock') {
    const fromIdx = toks.slice(g.start, g.end).findIndex((t) => t.w === 'from' || t.w === 'supplier');
    const sup =
      people.find((p) => toks[p.start - 1]?.w === 'from' || toks[p.start - 1]?.w === 'supplier') ??
      people.find((p) => p.knownSupplier) ??
      people.find((p) => isNameSlot(toks, p.start, p.end) && fromIdx < 0);
    if (sup) {
      cmd.supplier = sup.knownSupplier ? sup.knownSupplier.name : titleCase(sup.name);
      for (let k = sup.start; k < sup.end; k++) mark(k);
    }
  } else {
    const ordered = [...people].sort((a, b) => Number(b.correction) - Number(a.correction) || a.start - b.start);
    const person = ordered[0];
    if (person) {
      cmd.person = person.known ? person.known.name : titleCase(person.name);
      cmd.personId = person.known?.id ?? null;
      for (const p of people) for (let k = p.start; k < p.end; k++) mark(k);
    } else if (lastPerson && (toks.slice(g.start, g.end).some((t) => ['he', 'she', 'they', 'him', 'her', 'his', 'e', 'im', 'dem', 'am'].includes(t.w)) || subjectLeftOut(g, toks, cls))) {
      // "… and she paid her old debt": the person named before.
      cmd.person = lastPerson.known ? lastPerson.known.name : titleCase(lastPerson.name);
      cmd.personId = lastPerson.known?.id ?? null;
    }
  }

  // ── Numbers ──────────────────────────────────────────────────────────────
  const numRole = new Map<number, string>();
  const take = (k: number, role: string) => {
    numRole.set(k, role);
    mark(k);
  };
  const linkedCue = (k: number, test: (x: string) => boolean, reach = 3): number => {
    // A cue word before the number, with only linking words between.
    for (let j = k - 1; j >= g.start && j >= k - reach - 1; j--) {
      if (test(toks[j].w) && cls[j] !== 'product' && cls[j] !== 'person') return j;
      if (!LINK.has(toks[j].w) && cls[j] !== 'filler' && cls[j] !== 'pron' && !(cls[j] === 'cue' && toks[j].w === 'naira')) return -1;
    }
    return -1;
  };
  const cueAfter = (k: number, test: (x: string) => boolean, reach = 2): number => {
    for (let j = k + 1; j < g.end && j <= k + reach + 1; j++) {
      if (toks[j].pause) return -1;
      if (test(toks[j].w) && cls[j] !== 'product') return j;
      if (!LINK.has(toks[j].w) && cls[j] !== 'filler' && toks[j].w !== 'naira') return -1;
    }
    return -1;
  };

  // Items, in the order said.
  type Pending = { start: number; end: number; item: CommandItem; product: EngineProduct | null };
  const itemList: Pending[] = [];
  if (action === 'sale' || action === 'add_stock' || action === null) {
    // "The milk that comes in a tin": when several products fit the name, a word said
    // elsewhere in the event that is in only one of their names settles it.
    const settle = (p: ProductSpan) => {
      const pick = pickProduct(p.cands);
      if (pick.clear || pick.options.length < 2) return pick.clear;
      const others = new Set(toks.slice(g.start, g.end).filter((t, j) => (g.start + j < p.start || g.start + j >= p.end) && t.num === undefined && !STOP.has(t.w) && !FIRST_PERSON.has(t.w)).map((t) => t.w));
      const named = pick.options.filter((o) => normalizeText(o.name).split(' ').some((x) => others.has(x) || others.has(`${x}s`)));
      return named.length === 1 ? named[0] : null;
    };
    const spans = [
      ...products.map((p) => {
        const product = settle(p);
        return { start: p.start, end: p.end, name: toks.slice(p.start, p.end).map(surface).join(' '), product, id: product?.id ?? null, correction: p.correction };
      }),
      ...unknownItems.map((u) => ({ start: u.start, end: u.end, name: u.words.join(' '), product: null as EngineProduct | null, id: null as string | null, correction: false })),
    ].sort((a, b) => a.start - b.start);
    const saidNew = action === 'add_stock' && (has(words, ['new', 'product']) >= 0 || has(words, ['new', 'products']) >= 0 || has(words, ['new', 'item']) >= 0);
    for (const s of spans) {
      const item = emptyItem({ name: titleCase(s.name), productId: s.id });
      const span = products.find((p) => p.start === s.start);
      const exact = !!span && !!s.product && (span.cands[0]?.covers ?? 0) >= 0.99 && (span.cands[0]?.score ?? 0) >= 0.9;
      if (saidNew && !exact) {
        // The name as said, with a size said after it ("Golden Morn 500g").
        let e = s.end;
        while (e < g.end && !toks[e].pause && (MEASURE.test(toks[e].w) || (cls[e] === 'content' && e - s.end < 2))) e++;
        item.name = titleCase(toks.slice(s.start, e).map(surface).join(' '));
        item.productId = null;
        item.isNew = true;
        itemList.push({ start: s.start, end: e, item, product: null });
        for (let k = s.start; k < e; k++) mark(k);
        continue;
      }
      if (s.correction && itemList.length) {
        // "2 Coke, sorry, Fanta": the new item takes the old one's place.
        const prev = itemList[itemList.length - 1];
        prev.item = { ...item, quantity: prev.item.quantity, unit: prev.item.unit };
        prev.start = Math.min(prev.start, s.start);
        prev.end = s.end;
        prev.product = s.product;
        continue;
      }
      itemList.push({ start: s.start, end: s.end, item, product: s.product });
      for (let k = s.start; k < s.end; k++) mark(k);
    }
  }

  // Quantities and units next to each item: "2 bags of rice", "a carton of Indomie", "Maltina two", "rice 2 bags".
  for (const it of itemList) {
    // A measure before the item, in the product's own kind of unit: "500ml of groundnut oil", "2kg of rice".
    const measureAt = toks[it.start - 1]?.w === 'of' ? it.start - 2 : it.start - 1;
    const measure = measureAt >= g.start ? MEASURE.exec(toks[measureAt].w) : null;
    if (measure && it.product) {
      const unit = MEASURE_UNIT[measure[2]];
      const base = UNIT_WORDS[normalizeText(it.product.unit)] ?? normalizeText(it.product.unit);
      if (unit && (unit === base || (base === 'litre' && unit === 'ml') || (base === 'kg' && unit === 'g'))) {
        it.item.quantity = Number(measure[1]);
        it.item.unit = unit;
        mark(measureAt);
        if (measureAt < it.start - 1) mark(it.start - 1);
        continue;
      }
    }
    let k = it.start - 1;
    let unit: string | null = null;
    while (k >= g.start && (toks[k].w === 'of' || ['big', 'small', 'the', 'more', 'extra', 'new', 'full', 'whole'].includes(toks[k].w) || cls[k] === 'unit')) {
      if (cls[k] === 'unit' && !unit) unit = UNIT_WORDS[toks[k].w];
      k--;
    }
    const q = toks[k];
    const priceOfPrevious = q && (q.num ?? 0) >= 50 && (cls[k - 1] === 'product' || cls[k - 1] === 'item');
    const acrossPause = toks[k + 1]?.pause && k + 1 <= it.start;
    if (q && cls[k] === 'num' && !q.money && !numRole.has(k) && !priceOfPrevious && !acrossPause && !(linkedMoneyCue(toks, k) && k + 1 < it.start && cls[k + 1] !== 'unit')) {
      it.item.quantity = q.num!;
      take(k, 'quantity');
      if (unit) it.item.unit = unit;
      continue;
    }
    if (q && ['a', 'an', 'one'].includes(q.w) && inGroup(k)) {
      it.item.quantity = 1;
      if (unit) it.item.unit = unit;
      mark(k);
      continue;
    }
    if (q && q.frac && inGroup(k)) {
      // "half bag of rice", "half a dozen eggs"
      it.item.quantity = q.num!;
      if (unit) it.item.unit = unit;
      take(k, 'quantity');
      continue;
    }
    if (unit) it.item.unit = unit;
    // After the item: "Maltina two", "rice 2 bags", "Indomie 3 cartons"
    let a = it.end;
    while (a < g.end && (cls[a] === 'filler')) a++;
    const after = toks[a];
    if (after && cls[a] === 'num' && !after.money && !numRole.has(a) && (!after.pause || cls[a + 1] === 'unit')) {
      const unitNext = cls[a + 1] === 'unit';
      const p = it.product;
      const price = p ? (action === 'add_stock' ? p.costPrice : p.sellingPrice) : 0;
      const looksLikePrice = price > 0 && Math.abs(after.num! - price) <= price * 0.5 && !unitNext;
      const priceCueNext = cueAfter(a, (x) => PRICE_WORDS.has(x)) >= 0;
      if (unitNext || (!looksLikePrice && !priceCueNext && after.num! <= 500 && Number.isInteger(after.num!))) {
        it.item.quantity = after.num!;
        take(a, 'quantity');
        if (unitNext) {
          it.item.unit = UNIT_WORDS[toks[a + 1].w];
          mark(a + 1);
        }
      }
    }
  }

  // "Our rice man brought ten bags", "the Indomie …, na one carton", "the milk …, I
  // sold six": a count said apart from the only item counts that item. Without a
  // unit it must be small and far below the price, so "Coke, 300" stays a price.
  if (itemList.length === 1 && itemList[0].item.quantity === null) {
    const it = itemList[0];
    const p = it.product;
    const price = p ? (action === 'add_stock' ? p.costPrice : p.sellingPrice) : 0;
    for (let k = g.start; k < g.end; k++) {
      const t = toks[k];
      if (cls[k] !== 'num' || t.money || t.ordinal || t.frac || t.percent || numRole.has(k) || (k >= it.start && k < it.end)) continue;
      if (['percent', 'discount', 'off'].includes(toks[k + 1]?.w ?? '')) continue;
      const unitNext = cls[k + 1] === 'unit';
      if (unitNext && allProducts.some((x) => x.start === k + 2 || (toks[k + 2]?.w === 'of' && x.start === k + 3))) continue;
      if (!unitNext) {
        const prev = toks[k - 1]?.w ?? '';
        const small = Number.isInteger(t.num) && t.num! <= 100 && (price <= 0 || t.num! < price * 0.2);
        if (!small || PRICE_WORDS.has(prev) || ['for', 'naira', 'paid', 'pay', 'owes', 'owe', 'balance'].includes(prev) || cueAfter(k, (x) => PRICE_WORDS.has(x) || x === 'naira') >= 0) continue;
        if (allProducts.some((x) => x.start === k + 1) || allItems.some((x) => x.start === k + 1)) continue;
      }
      it.item.quantity = t.num!;
      take(k, 'quantity');
      if (unitNext) {
        it.item.unit = UNIT_WORDS[toks[k + 1].w] ?? null;
        mark(k + 1);
      }
      break;
    }
  }
  // "two crates of 24" bottles: the count is in the small unit.
  for (const it of itemList) {
    if (it.item.quantity === null) continue;
    const at = toks.findIndex((t, k) => inGroup(k) && numRole.get(k) === 'quantity' && t.num === it.item.quantity);
    if (at < 0 || cls[at + 1] !== 'unit' || toks[at + 2]?.w !== 'of') continue;
    const inner = toks[at + 3];
    if (!inner || inner.num === undefined || inner.money || !(inner.num >= 2) || numRole.has(at + 3) || cls[at + 3] === 'product') continue;
    it.item.quantity = it.item.quantity * inner.num;
    it.item.unit = cls[at + 4] === 'unit' ? UNIT_WORDS[toks[at + 4].w] ?? null : null;
    take(at + 3, 'quantity');
    if (cls[at + 4] === 'unit') mark(at + 4);
  }

  // Eggs are counted one by one: "6 eggs" is 6 pieces, not 6 dozen.
  for (const it of itemList) {
    if (it.product && it.item.quantity !== null && !it.item.unit && normalizeText(it.product.unit) === 'dozen' && !/dozen|crate|tray/i.test(it.item.name)) it.item.unit = 'piece';
  }
  // The same product twice in one event is one line: a restart ("four Semovita, six Semovita"),
  // or the item said twice ("charging for two phones"). The later figures win.
  for (let i = itemList.length - 1; i > 0; i--) {
    const b = itemList[i];
    if (!b.item.productId) continue;
    const j = itemList.findIndex((x, xi) => xi < i && x.item.productId === b.item.productId);
    if (j < 0) continue;
    const a = itemList[j];
    const qtyFromB = b.item.quantity !== null;
    a.item = {
      ...a.item,
      quantity: qtyFromB ? b.item.quantity : a.item.quantity,
      unit: qtyFromB ? b.item.unit : a.item.unit ?? b.item.unit,
      unitPrice: b.item.unitPrice ?? a.item.unitPrice,
      lineTotal: b.item.lineTotal ?? a.item.lineTotal,
      sellingPrice: b.item.sellingPrice ?? a.item.sellingPrice,
    };
    a.end = Math.max(a.end, b.end);
    itemList.splice(i, 1);
  }

  // Money words: which number is which.
  const itemBefore = (k: number) => {
    let best: Pending | null = null;
    for (const it of itemList) if (it.end <= k) best = it;
    return best;
  };
  for (let k = g.start; k < g.end; k++) {
    if (cls[k] !== 'num' || numRole.has(k)) continue;
    const t = toks[k];
    if (t.ordinal) continue;
    // Percent: discounts ("10% discount", "discount of 10 percent")
    if (t.percent) {
      if (linkedCue(k, (x) => DISCOUNT_WORDS.has(x), 4) >= 0 || cueAfter(k, (x) => DISCOUNT_WORDS.has(x), 2) >= 0) {
        cmd.discountPercent = t.num!;
        take(k, 'discountPercent');
      }
      continue;
    }
    // Fractions: "paid half", "half of it"
    if (t.frac) {
      if (linkedCue(k, (x) => PAY_WORDS.has(x), 3) >= 0 || cueAfter(k, (x) => ['payment', 'paid', 'pay'].includes(x), 3) >= 0) {
        cmd.paidFraction = t.num!;
        take(k, 'paidFraction');
      }
      continue;
    }
    const before = (test: (x: string) => boolean, reach = 3) => linkedCue(k, test, reach) >= 0;
    const after = (test: (x: string) => boolean, reach = 2) => cueAfter(k, test, reach) >= 0;
    if (before((x) => DISCOUNT_WORDS.has(x)) || after((x) => DISCOUNT_WORDS.has(x) && x !== 'less' && x !== 'cut')) {
      cmd.discount = t.num!;
      take(k, 'discount');
      continue;
    }
    // Split payment: "5000 cash and 3000 transfer", "cash 5k, transfer the rest"
    // The method word right after the number wins ("5k transfer 7k cash"), then "by transfer", then the word before.
    const isCash = (x?: string) => !!x && CASH_WORDS.has(x);
    const isBank = (x?: string, at?: number) => !!x && (TRANSFER_WORDS.has(x) || POS_WORDS.has(x) || (at !== undefined && cls[at] === 'account'));
    const nx = toks[k + 1]?.w === 'naira' ? k + 2 : k + 1;
    const viaWord = ['by', 'in', 'into', 'via', 'through', 'na', 'for', 'with', 'to'].includes(toks[nx]?.w ?? '') && nx + 1 < g.end;
    const viaMine = viaWord && ['my', 'our', 'the'].includes(toks[nx + 1]?.w ?? '') ? nx + 2 : nx + 1;
    const nextM = isCash(toks[nx]?.w) ? 'cash' : isBank(toks[nx]?.w, nx) ? 'bank' : viaWord && isCash(toks[nx + 1]?.w) ? 'cash' : viaWord && isBank(toks[viaMine]?.w, viaMine) ? 'bank' : null;
    const prevM = isCash(toks[k - 1]?.w) ? 'cash' : isBank(toks[k - 1]?.w, k - 1) ? 'bank' : null;
    const m = toks[nx]?.pause ? prevM : nextM ?? prevM;
    const cashNear = m === 'cash';
    const transferNear = m === 'bank';
    if (cmd.method === 'mixed' && (cashNear || transferNear)) {
      if (cashNear && !transferNear) {
        cmd.cashPart = t.num!;
        take(k, 'cashPart');
        continue;
      }
      if (transferNear && !cashNear) {
        cmd.transferPart = t.num!;
        take(k, 'transferPart');
        continue;
      }
    }
    const oweAfter = cueAfter(k, (x) => ['balance', 'remaining', 'remain', 'left', 'outstanding', 'owing', 'unpaid', 'credit', 'short'].includes(x), 3);
    const towards = oweAfter >= 0 && before((x) => PAY_WORDS.has(x), 2) && toks.slice(k + 1, oweAfter).some((x) => ['for', 'towards', 'toward', 'into', 'against'].includes(x.w));
    const oweBefore = linkedCue(k, (x) => OWE_WORDS.has(x) || x === 'credit' || x === 'debt', 3);
    const debtBeingPaid = action === 'debt_payment' && oweBefore >= 0 && ['debt', 'debts'].includes(toks[oweBefore].w);
    // "brought the 5k she was owing": the money paid is the money owed.
    const theOwed = action === 'debt_payment' && oweAfter >= 0 && toks[k - 1]?.w === 'the' && cmd.amount === null;
    if (!towards && !debtBeingPaid && !theOwed && (oweBefore >= 0 || oweAfter >= 0)) {
      if (action === 'new_debt') {
        cmd.amount = t.num!;
        take(k, 'amount');
      } else if (action === 'debt_payment') {
        // "paid 1000, remain 1500": what is left after paying (a check only)
        cmd.owed = t.num!;
        take(k, 'owed');
      } else {
        cmd.owed = t.num!;
        take(k, 'owed');
      }
      continue;
    }
    const forEach = ['each', 'per', 'apiece'].includes(toks[k + 1]?.w ?? '') && (action === 'sale' || action === 'add_stock') && itemList.length > 0;
    if (!forEach && before((x) => PAY_WORDS.has(x) || x === 'collected' || x === 'received' || x === 'got', 3)) {
      const forGoods = action === 'add_stock' && toks[k + 1]?.w === 'for' ? itemList.filter((x) => x.start > k + 1) : [];
      if (forGoods.length === 1 && forGoods[0].item.unitPrice === null && forGoods[0].item.lineTotal === null) {
        forGoods[0].item.lineTotal = t.num!;
        forGoods[0].item.priceBasis = 'line';
        take(k, 'lineTotal');
        continue;
      }
      if (forGoods.length > 1 && cmd.total === null) {
        cmd.total = t.num!;
        take(k, 'total');
        continue;
      }
      if (action === 'debt_payment' || action === 'expense' || action === 'new_debt') {
        if (cmd.amount === null) {
          cmd.amount = t.num!;
          take(k, 'amount');
          continue;
        }
      } else {
        cmd.paid = t.num!;
        take(k, 'paid');
        continue;
      }
    }
    const sellingWord = (x: string) => x === 'selling' || x === 'sell' || x === 'sells';
    if (action === 'add_stock' && (before(sellingWord, 3) || (toks[k - 1]?.w === 'price' && sellingWord(toks[k - 2]?.w ?? '')))) {
      const it = itemBefore(k) ?? itemList[itemList.length - 1];
      if (it) {
        it.item.sellingPrice = t.num!;
        take(k, 'sellingPrice');
        continue;
      }
    }
    if (action === 'sale' || action === 'add_stock') {
      // Price for one: "85k each", "at 500", "500 per bottle", "@ 300"
      if (after((x) => x === 'each' || x === 'apiece' || x === 'per' || x === 'a', 2) || before((x) => x === 'at' || x === '@' || x === 'each' || x === 'per' || x === 'rate' || x === 'price' || x === 'cost' || x === 'costs' || x === 'na', 2)) {
        const it = itemBefore(k) ?? itemList[0];
        if (it) {
          // "2 Coke and 2 Fanta, 300 each": every item said before without a price
          const each = after((x) => x === 'each', 2) ? itemList.filter((x) => x.end <= k && x.item.unitPrice === null && x.item.lineTotal === null) : [it];
          for (const x of each.length ? each : [it]) {
            if (action === 'add_stock' && after((x2) => ['selling', 'sell'].includes(x2), 3)) x.item.sellingPrice = t.num!;
            else x.item.unitPrice = t.num!;
          }
          take(k, 'unitPrice');
          continue;
        }
      }
      // Selling price when adding stock: "sell 500 each", "I go sell am 600"
      if (action === 'add_stock' && before((x) => x === 'sell' || x === 'selling' || x === 'sells', 4)) {
        const it = itemBefore(k) ?? itemList[itemList.length - 1];
        if (it) {
          it.item.sellingPrice = t.num!;
          take(k, 'sellingPrice');
          continue;
        }
      }
      if (before((x) => TOTAL_WORDS.has(x), 3) || after((x) => x === 'total' || x === 'altogether' || x === 'together', 2)) {
        cmd.total = t.num!;
        take(k, 'total');
        continue;
      }
      // "for 5000": the line's amount (one item before) or the total (several)
      if (before((x) => x === 'for' || x === 'make', 2) || before((x) => x === 'sold', 1)) {
        const its = itemList.filter((x) => x.end <= k);
        if (its.length === 1 && its[0].item.unitPrice === null && its[0].item.lineTotal === null) {
          its[0].item.lineTotal = t.num!;
          its[0].item.priceBasis = 'line';
          take(k, 'lineTotal');
          continue;
        }
        if (its.length > 1) {
          cmd.total = t.num!;
          take(k, 'total');
          continue;
        }
      }
    }
  }

  // Numbers left: money for a single item, the amount for debts and expenses.
  const left = toks.slice(g.start, g.end).filter((t) => cls[t.i] === 'num' && !numRole.has(t.i) && !t.ordinal && !t.percent && !t.frac);
  for (const t of left) {
    const k = t.i;
    if (action === 'expense' || action === 'new_debt' || action === 'debt_payment') {
      if (cmd.amount === null && (t.money || t.num! >= 10)) {
        cmd.amount = t.num!;
        take(k, 'amount');
      }
      continue;
    }
    if (action === 'sale' || action === 'add_stock') {
      // A count right before an unknown word that is not an item ("2 of them")
      const isMoney = t.money || t.num! >= 50 || (t.alts?.length ?? 0) > 0;
      if (!isMoney) {
        const noQty = itemList.find((x) => x.item.quantity === null);
        if (noQty && itemList.length === 1) {
          noQty.item.quantity = t.num!;
          take(k, 'quantity');
        }
        continue;
      }
      const its = itemList.filter((x) => x.end <= k);
      const target = its.length ? its[its.length - 1] : itemList[0];
      const priced = itemList.some((x) => x.item.unitPrice !== null || x.item.lineTotal !== null);
      if (itemList.length === 1 && !priced && target) {
        // One item, a money number with no cue word: price for one, or for all of them.
        target.item.lineTotal = t.num!;
        take(k, 'lineTotal');
        continue;
      }
      if (itemList.length > 1 && cmd.total === null && !priced) {
        // Each item followed by its own price ("rice 85k, beans 120k")
        const own = itemList.find((x) => x.end <= k && x.item.lineTotal === null && x.item.unitPrice === null && !itemList.some((y) => y.start > x.end && y.start < k));
        if (own) {
          own.item.lineTotal = t.num!;
          take(k, 'lineTotal');
          continue;
        }
        cmd.total = t.num!;
        take(k, 'total');
        continue;
      }
      if (itemList.length > 1 && priced) {
        const own = itemList.find((x) => x.end <= k && x.item.lineTotal === null && x.item.unitPrice === null && !itemList.some((y) => y.start > x.end && y.start < k));
        if (own) {
          own.item.lineTotal = t.num!;
          take(k, 'lineTotal');
          continue;
        }
      }
      if (!itemList.length && cmd.total === null) {
        cmd.total = t.num!;
        take(k, 'total');
      }
    }
  }

  // "she still owes me for it", "him never pay": owing with no amount is owing it all.
  if (action === 'sale' && cmd.paid === null && cmd.owed === null && cmd.paidFraction === null && !cmd.paidInFull && !cmd.credit) {
    const owesFor = words.some((x, i) => ['owes', 'owe', 'owing'].includes(x) && !FIRST_PERSON.has(words[i - 1] ?? '')) && !toks.slice(g.start, g.end).some((t, j) => t.num !== undefined && (t.money || t.num >= 50) && !numRole.has(g.start + j));
    if (owesFor) cmd.credit = true;
  }

  // "Emeka collect one bag of rice, e go pay Friday": nothing paid now. A number
  // after the promise is what is still to come ("she will pay 30k Friday").
  if (action === 'sale') {
    const fp = futurePayAt(toks, g.start, g.end);
    if (fp >= 0) {
      const promised = toks.slice(fp + 1, Math.min(g.end, fp + 5)).find((t) => numRole.get(t.i) === 'paid');
      if (promised && cmd.paid === promised.num) {
        cmd.paid = null;
        cmd.owed = promised.num!;
        numRole.set(promised.i, 'owed');
      } else if (cmd.paid === null && cmd.owed === null && cmd.paidFraction === null && !cmd.paidInFull) {
        cmd.credit = true;
      }
    }
  }

  // Money said that has no role yet: asked about, never dropped.
  const unplaced = toks.slice(g.start, g.end).filter((t) => cls[t.i] === 'num' && !numRole.has(t.i) && !t.ordinal && (t.money || t.num! >= 10 || t.percent));
  if (unplaced.length) cmd.unplaced = unplaced.map((t) => t.num!);

  // "Chidi cleared his debt", "John don clear all": cleared with no amount is everything owed.
  if (action === 'debt_payment' && cmd.amount === null && cmd.paidFraction === null && words.some((x) => ['clear', 'cleared', 'clears', 'settle', 'settled', 'settles', 'complete', 'completed', 'finish', 'finished', 'offset'].includes(x))) {
    cmd.paidInFull = true;
  }

  // ── Amount said with "paid" in a sale: if credit was also said, it's a part payment.
  if (cmd.paid !== null && cmd.credit) cmd.credit = false;

  // ── Expense: category and description ───────────────────────────────────
  if (action === 'expense') {
    const descWords: string[] = [];
    const DESC_NOUNS = new Set(['shop', 'store', 'office', 'house', 'generator', 'gen', 'car', 'motor', 'bus', 'van', 'staff', 'bill', 'bills', 'goods', 'market', 'monthly', 'month', 'week', 'weekly', 'daily']);
    for (let k = g.start; k < g.end; k++) {
      const x = toks[k].w;
      if (cls[k] === 'account') continue;
      if (EXPENSE_WORDS[x] || has(['light', 'bill', 'water'], [x]) >= 0) {
        if (!cmd.category) cmd.category = EXPENSE_WORDS[x] as Command['category'];
        descWords.push(x);
        mark(k);
      } else if (cls[k] === 'content' || cls[k] === 'item' || cls[k] === 'product' || (DESC_NOUNS.has(x) && cls[k] !== 'date')) {
        descWords.push(x);
        mark(k);
      }
    }
    if (has(words, ['water', 'bill']) >= 0 || has(words, ['water', 'rate']) >= 0) cmd.category = 'water';
    if (has(words, ['light', 'bill']) >= 0) cmd.category = 'electricity';
    if ((words.includes('fuel') || words.includes('petrol') || words.includes('diesel')) && words.some((x) => ['car', 'bus', 'keke', 'okada', 'bike', 'motor', 'van', 'truck', 'delivery', 'vehicle'].includes(x))) cmd.category = 'transport';
    if (descWords.length) cmd.description = titleCase(descWords.join(' '));
  }

  // ── Debts: what for ("for school fees") ─────────────────────────────────
  if (action === 'new_debt') {
    const forIdx = toks.findIndex((t, k) => inGroup(k) && t.w === 'for' && cls[k + 1] !== 'num');
    if (forIdx >= 0) {
      // Up to the next pause, without dates, amounts, people or filler ("for the school fees" → "school fees").
      const span: Tok[] = [];
      for (let k = forIdx + 1; k < g.end; k++) {
        if (k > forIdx + 1 && toks[k].pause) break;
        if (['num', 'date', 'person', 'filler', 'pron'].includes(cls[k])) continue;
        span.push(toks[k]);
      }
      while (span.length && STOP.has(span[0].w)) span.shift();
      while (span.length && STOP.has(span[span.length - 1].w) && span[span.length - 1].w !== 'money') span.pop();
      if (span.some((t) => cls[t.i] === 'content' || cls[t.i] === 'item' || EXPENSE_WORDS[t.w])) {
        cmd.note = span.map((t) => t.w).join(' ');
        span.forEach((t) => mark(t.i));
      }
    }
  }

  // Words around an unknown item are its name, not unknown words.
  cmd.items = itemList.map((x) => x.item);
  for (const it of itemList) for (let k = it.start; k < it.end; k++) mark(k);
  for (const it of unknownItems) for (let k = it.start; k < it.end; k++) mark(k);

  const saidSomething =
    cmd.action || cmd.items.length || cmd.person || cmd.supplier || cmd.unplaced?.length || cmd.credit || cmd.paidInFull || cmd.method || cmd.date || cmd.dueDate ||
    [cmd.amount, cmd.total, cmd.paid, cmd.owed, cmd.paidFraction, cmd.discount, cmd.discountPercent, cmd.cashPart, cmd.transferPart].some((v) => v !== null);
  if (!saidSomething) {
    // Nothing to record in this part ("ehn", "that's all")
    return toks.slice(g.start, g.end).some((t) => cls[t.i] === 'content') ? cmd : null;
  }
  // Numbers that can be heard two ways ("one-five", "two thousand five"): kept, so the right one is picked or asked.
  for (let k = g.start; k < g.end; k++) {
    const t = toks[k];
    if (!t.alts?.length || t.num === undefined) continue;
    const role = numRole.get(k);
    const values = [t.num, ...t.alts];
    const said = t.said ?? t.w;
    if (role === 'unitPrice' || role === 'lineTotal') {
      const ii = cmd.items.findIndex((x) => x[role] === t.num);
      if (ii >= 0) (cmd.choices ??= []).push({ field: action === 'add_stock' ? 'cost' : 'price', item: ii, values, said });
    } else if ((role === 'paid' || role === 'owed' || role === 'amount' || role === 'total') && cmd[role] === t.num) {
      (cmd.choices ??= []).push({ field: role, values, said });
    }
  }
  return cmd;
}

/** "e go pay Friday", "she will pay me 6,000", "he'll bring it": a payment still to come. */
const FUTURE = new Set(['go', 'will', 'wil', 'shall', 'gonna', 'gon', 'promise', 'promised', 'promises', 'hell', 'shell', 'ill', 'theyll', 'would']);
function futurePayAt(toks: Tok[], start: number, end: number): number {
  for (let k = start; k < end; k++) {
    if (!(PAY_WORDS.has(toks[k].w) || ['return', 'bring', 'balance', 'complete', 'refund', 'settle', 'clear', 'pay'].includes(toks[k].w))) continue;
    for (let j = k - 1; j >= start && j >= k - 3; j--) {
      if (FUTURE.has(toks[j].w)) return k;
      if (!['come', 'still', 'later', 'to', 'dey', 'surely', 'then', 'e', 'he', 'she', 'they', 'im', 'not'].includes(toks[j].w)) break;
    }
  }
  return -1;
}

/** "… and bought 2 Coke": the one who acted was named in the part before. */
function subjectLeftOut(g: Group, toks: Tok[], cls: Cls[]) {
  const first = toks.slice(g.start, g.end).find((t) => !['and', 'then', 'also', 'so', 'plus', 'later'].includes(t.w) && cls[t.i] !== 'filler');
  return !!first && isActorVerb(first.w) && g.start > 0;
}

/** A number right after "paid", "owes", "balance"… is money, not a count. */
function linkedMoneyCue(toks: Tok[], k: number) {
  for (let j = k - 1; j >= 0 && j >= k - 3; j--) {
    const x = toks[j].w;
    if (PAY_WORDS.has(x) || OWE_WORDS.has(x) || TOTAL_WORDS.has(x) || DISCOUNT_WORDS.has(x) || x === 'at' || x === 'for' || x === 'price') return true;
    if (!LINK.has(x)) return false;
  }
  return false;
}

function isDebtor(p: PersonSpan, ctx: ReadContext) {
  if (p.known) return ctx.debtors.some((d) => (d.id && d.id === p.known!.id) || normalizeText(d.name) === normalizeText(p.known!.name));
  return ctx.debtors.some((d) => normalizeText(d.name) === normalizeText(p.name));
}
