// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: the conversation
//
// A spoken record can take a few turns: the first sentence, then short
// answers ("two", "the first one", "she paid 5k", "transfer"), corrections
// ("no, 3 bottles", "make it Dell charger") or "cancel". Every answer is
// merged into the pending command and the whole record is worked out again,
// so nothing said earlier is lost and nothing is asked twice.
// ============================================================

import { buildDrafts, type BuildContext, type BuildResult } from './build';
import { cloneCommand, emptyCommand, emptyItem, type Command, type CommandItem, type Reading, type VoiceAction } from './command';
import { findDates } from './dates';
import { CANCEL_PHRASES, CASH_WORDS, CREDIT_PHRASES, EXPENSE_WORDS, FILLERS, NO, ORDINAL_WORDS, OWE_WORDS, POS_WORDS, STOP, TITLES, TRANSFER_WORDS, YES } from './lexicon';
import { pickProduct, productCandidates, personFit, wordSim } from './match';
import { readUtterance, type ReadContext } from './parse';
import { normalizeText, titleCase, tokenize, type Tok } from './text';
import type { VoiceDraft, VoiceQuestion, VoiceQuestionOption } from './types';

export type EngineContext = BuildContext;

export interface Pending {
  commands: Command[];
  question: VoiceQuestion | null;
  /** Everything said so far, in order. */
  said: string[];
  /** How many questions have been asked. */
  asked: number;
  /** Spoken names matched to a product by the user's choice ("charger" → HP Charger). */
  learned: Record<string, string>;
  /** Words the local reader could not place in the first sentence. */
  unknown: string[];
}

export type Turn =
  | { status: 'ask'; state: Pending; question: VoiceQuestion }
  | { status: 'ready'; state: Pending; drafts: VoiceDraft[] }
  /** final: clearly not a record, so there is no point asking the language model either. */
  | { status: 'unsupported'; state: Pending; message: string; final?: boolean }
  | { status: 'cancelled' };

const readCtx = (ctx: EngineContext): ReadContext => ({
  today: ctx.today,
  products: ctx.products,
  customers: ctx.customers,
  suppliers: ctx.suppliers,
  debtors: ctx.openDebts.map((d) => ({ id: d.customerId, name: d.customerName, balance: d.balance })),
  aliases: ctx.aliases,
  accounts: ctx.accounts,
});

const TAKES_ACCOUNT = new Set<VoiceAction | null>(['sale', 'debt_payment']);

/**
 * The model's reading has no account field: the account named in the
 * sentence ("transfer to my Opay") is taken from the shop's own list, for the
 * one sale or payment it belongs to.
 */
function withSpokenAccount(text: string, r: Reading, ctx: EngineContext): Reading {
  if (r.source !== 'model' || !ctx.accounts?.length) return r;
  const local = readUtterance(text, readCtx(ctx)).commands.filter((c) => c.account);
  const paying = r.commands.filter((c) => TAKES_ACCOUNT.has(c.action) && c.method && c.method !== 'cash');
  if (local.length !== 1 || paying.length !== 1) return r;
  paying[0].account = local[0].account;
  paying[0].accountId = local[0].accountId;
  return r;
}

const wordsOf = (text: string) => normalizeText(text).split(' ').filter(Boolean);
const hasPhrase = (words: string[], phrase: string[]) => words.some((_, i) => phrase.every((p, j) => words[i + j] === p));

export function isCancel(text: string) {
  const w = wordsOf(text);
  return CANCEL_PHRASES.some((p) => hasPhrase(w, p));
}

function finish(state: Pending, result: BuildResult): Turn {
  if (result.status === 'ask') {
    return { status: 'ask', state: { ...state, question: result.question, asked: state.asked + 1 }, question: result.question };
  }
  if (result.status === 'unsupported') return { status: 'unsupported', state: { ...state, question: null }, message: result.message };
  return { status: 'ready', state: { ...state, question: null }, drafts: result.drafts };
}

/** First sentence: read it (locally, or a reading the model gave) and work it out. */
export function startTurn(text: string, ctx: EngineContext, reading?: Reading): Turn {
  if (isCancel(text)) return { status: 'cancelled' };
  const r = reading ? withSpokenAccount(text, { ...reading, commands: reading.commands.map(cloneCommand) }, ctx) : readUtterance(text, readCtx(ctx));
  const state: Pending = { commands: r.commands.map(cloneCommand), question: null, said: [text], asked: 0, learned: {}, unknown: r.unknown };
  if (r.notRecord) return { status: 'unsupported', state, message: r.notRecord, final: true };
  if (!r.commands.length) {
    return { status: 'unsupported', state, message: text.trim() ? "I couldn't tell what to record from that." : "I didn't hear anything." };
  }
  return finish(state, buildDrafts(state.commands, ctx));
}

// ─── The language model's reading ───────────────────────────────────────────
//
// The rules above read every sentence first. When they would ask a question
// (or can't make sense of it at all), the language model reads it too. Its
// reading is used only when it adds nothing that wasn't said, and it gets
// further: a finished card beats a question, a question beats "couldn't tell".

/**
 * How far a turn got: a finished record beats a question; a question about the
 * goods ("How many bicycles?") beats "What goods came in?", which beats "What
 * kind of record?".
 */
export function turnProgress(t: Turn): number {
  if (t.status === 'ready') return 3;
  if (t.status === 'ask') return t.question.slot.field === 'action' ? 1 : t.question.slot.field === 'items' ? 1.5 : 2;
  return t.status === 'unsupported' ? 0 : -1;
}

/** The rules would ask a question, or couldn't tell what it was: worth asking the language model too. */
export function wantsModel(t: Turn): boolean {
  return (t.status === 'unsupported' && !t.final) || t.status === 'ask';
}

/** Every amount said: each number token, and each figure in the text on its own ("5k and 2.5k" is 5,000 and 2,500, and 7,500 together). */
function numbersSaid(text: string): number[] {
  const out = tokenize(text).filter((t) => t.num !== undefined).map((t) => t.num!);
  for (const m of text.toLowerCase().matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b/g)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n)) out.push(m[2] === 'k' ? n * 1000 : m[2] === 'm' ? n * 1_000_000 : n);
  }
  return out;
}

/**
 * Why a language model's reading can't be used, or null when it only uses what
 * was said: every amount and count in it was said (a count of one may go
 * unsaid), every product is named in the sentence and is the only product those
 * words fit, every person was said, and "on credit" or a transfer/POS payment
 * was said. The cards show what was understood, but a figure, product or person
 * the model filled in on its own must never reach them.
 */
export function ungroundedReading(text: string, reading: Reading, ctx: EngineContext): string | null {
  const nums = numbersSaid(text);
  const words = wordsOf(text);
  const toks = tokenize(text).filter((t) => t.num === undefined).map((t) => t.w);
  const saidNumber = (n: number | null | undefined) => n === null || n === undefined || nums.some((x) => Math.abs(x - n) < 0.005);
  // "On credit", "he go pay later", "he owes": nothing was paid, said without a 0.
  const creditSaid = CREDIT_PHRASES.some((p) => hasPhrase(words, p)) || words.some((w) => OWE_WORDS.has(w));
  // A word of a name, said as it is or split in two ("coca cola" for Cocacola).
  const saidWord = (w: string) =>
    toks.some((t) => wordSim(t, w) >= 0.8) || toks.some((t, i) => i + 1 < toks.length && wordSim(t + toks[i + 1], w) >= 0.86);
  const nameSaid = (name: string) => {
    const ws = normalizeText(name).split(' ').filter((w) => w && !STOP.has(w) && !TITLES.has(w) && !/^\d/.test(w));
    return ws.length > 0 && ws.every(saidWord);
  };
  const personSaid = (name: string) => normalizeText(name).split(' ').filter((w) => w && !TITLES.has(w)).some(saidWord);
  for (const c of reading.commands) {
    for (const [field, v] of [['amount', c.amount], ['total', c.total], ['paid', c.paid], ['owed', c.owed], ['discount', c.discount], ['cash part', c.cashPart], ['transfer part', c.transferPart], ['percent', c.discountPercent], ['fraction', c.paidFraction]] as const) {
      // Nothing owed and no discount add nothing; nothing paid needs credit to have been said.
      if (v === 0 && (field === 'owed' || field === 'discount' || (field === 'paid' && creditSaid))) continue;
      if (!saidNumber(v)) return `${field} ${v} was not said`;
    }
    for (const it of c.items) {
      if (it.quantity !== null && it.quantity !== 1 && !saidNumber(it.quantity)) return `quantity ${it.quantity} was not said`;
      for (const v of [it.unitPrice, it.lineTotal, it.sellingPrice]) if (!saidNumber(v)) return `price ${v} was not said`;
      if (!it.name || !nameSaid(it.name)) return `"${it.name}" was not said`;
      if (it.productId) {
        // The words said must fit that product, and no other as well.
        const pick = pickProduct(productCandidates(it.name, ctx.products, ctx.aliases));
        if (pick.clear && pick.clear.id !== it.productId) return `"${it.name}" is ${pick.clear.name}`;
        if (!pick.clear && pick.options.length > 1) return `"${it.name}" fits ${pick.options.length} products`;
        if (!ctx.products.some((p) => p.id === it.productId)) return 'unknown product';
      }
    }
    if (c.person && !personSaid(c.person)) return `${c.person} was not said`;
    if (c.personId) {
      const known = [...ctx.customers, ...ctx.suppliers].find((p) => p.id === c.personId);
      if (!known || !personSaid(known.name)) return 'that person was not said';
    }
    if (c.supplier && !personSaid(c.supplier)) return `${c.supplier} was not said`;
    if (c.credit && !creditSaid) return 'credit was not said';
    if ((c.method === 'transfer' || c.method === 'mixed') && !words.some((w) => TRANSFER_WORDS.has(w)) && !(ctx.accounts ?? []).some((a) => personSaid(a.name))) return 'a transfer was not said';
    if (c.method === 'pos' && !words.some((w) => POS_WORDS.has(w)) && !(ctx.accounts ?? []).some((a) => a.channel !== 'transfer' && personSaid(a.name))) return 'POS was not said';
    if (c.method === 'mixed' && !words.some((w) => CASH_WORDS.has(w))) return 'cash was not said';
  }
  return null;
}

/** The rules' turn, or the language model's when it is grounded in what was said and gets further. */
export function withModelReading(text: string, local: Turn, reading: Reading, ctx: EngineContext): Turn {
  if (ungroundedReading(text, reading, ctx)) return local;
  const model = startTurn(text, ctx, reading);
  return turnProgress(model) > turnProgress(local) ? model : local;
}

/** Works the pending commands out again (after an edit outside the conversation). */
export function rebuild(state: Pending, ctx: EngineContext): Turn {
  return finish(state, buildDrafts(state.commands, ctx));
}

// ─── Reading short answers ──────────────────────────────────────────────────

const MONEY_CUES = new Set(['paid', 'pay', 'owes', 'owe', 'owing', 'balance', 'remain', 'remaining', 'discount', 'off', 'cash', 'transfer', 'pos', 'deposit', 'gave', 'left', 'total']);

/** The first number in an answer that isn't tied to a payment word ("two, and he paid 20k" → 2). */
function plainNumber(toks: Tok[], allowCued = false): number | null {
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.num === undefined || t.ordinal) continue;
    const before = [toks[i - 1]?.w, toks[i - 2]?.w];
    if (!allowCued && before.some((w) => w && MONEY_CUES.has(w))) continue;
    return t.num;
  }
  return null;
}

/** A number said as a selling price: "sell am 2,500", "selling price 600", "I go sell 4k". */
function sellingPriceIn(toks: Tok[]): { tok: Tok; value: number } | null {
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.num === undefined || t.ordinal) continue;
    for (let j = i - 1; j >= 0 && j >= i - 4; j--) {
      if (['sell', 'selling', 'sells', 'sale'].includes(toks[j].w)) return { tok: t, value: t.num };
      if (!['am', 'it', 'them', 'for', 'at', 'price', 'each', 'one', 'go', 'will', 'i', 'na', 'to'].includes(toks[j].w)) break;
    }
  }
  return null;
}

/** "the first one", "number 2", "second", "last one" → an index into the options. */
function ordinalPick(text: string, count: number): number | null {
  const w = wordsOf(text);
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    if (x in ORDINAL_WORDS) {
      const n = ORDINAL_WORDS[x];
      return n === -1 ? count - 1 : n - 1 < count ? n - 1 : null;
    }
    if ((x === 'number' || x === 'option' || x === 'no') && /^\d+$/.test(w[i + 1] ?? '')) {
      const n = Number(w[i + 1]);
      return n >= 1 && n <= count ? n - 1 : null;
    }
  }
  if (w.length === 1 && /^\d+$/.test(w[0]) && Number(w[0]) >= 1 && Number(w[0]) <= count && count <= 4) return Number(w[0]) - 1;
  return null;
}

/** Picks the option an answer names: "the first one", "Okafor", "Dell", "new". */
function matchOption(text: string, options: VoiceQuestionOption[]): VoiceQuestionOption | null {
  if (!options.length) return null;
  const w = wordsOf(text).filter((x) => !FILLERS.has(x) || x === 'new');
  const idx = ordinalPick(text, options.length);
  if (idx !== null) return options[idx];
  if (w.includes('new') || hasPhrase(w, ['add', 'am']) || hasPhrase(w, ['add', 'him']) || hasPhrase(w, ['add', 'her'])) {
    const n = options.find((o) => o.value === 'new');
    if (n) return n;
  }
  const said = w.join(' ');
  if (!said) return null;
  // Exact value ("each", "line", a number)
  const byValue = options.find((o) => normalizeText(o.value) === said);
  if (byValue) return byValue;
  let best: { o: VoiceQuestionOption; s: number } | null = null;
  let second = 0;
  for (const o of options) {
    if (o.value === 'new') continue;
    const label = normalizeText(o.label.replace(/\(.*\)/, ''));
    const s = Math.max(personFit(label, said), labelWordScore(label, w));
    if (!best || s > best.s) {
      second = best?.s ?? 0;
      best = { o, s };
    } else if (s > second) second = s;
  }
  if (best && best.s >= 0.75 && best.s - second >= 0.1) return best.o;
  return null;
}

/** Share of the answer's words found in an option's label. */
function labelWordScore(label: string, words: string[]) {
  const lw = label.split(' ');
  const useful = words.filter((x) => x.length > 1 && !['the', 'one', 'it', 'is', 'was', 'that', 'this', 'na', 'e', 'be'].includes(x));
  if (!useful.length) return 0;
  const hits = useful.filter((x) => lw.some((y) => wordSim(x, y) >= 0.8)).length;
  return hits / useful.length;
}

/** Name in an answer, without the small words around it ("na Ada", "it's Mama Tunde", "him name be Musa"). */
function nameFrom(text: string): string {
  const drop = new Set([...FILLERS, 'it', 'its', 'is', 'was', 'na', 'him', 'her', 'his', 'name', 'be', 'called', 'the', 'customer', 'supplier', 'person', 'one', 'that', 'mr', 'mrs', 'miss', 'from', 'to', 'for']);
  const keep = new Set(['mama', 'papa', 'iya', 'baba', 'alhaji', 'alhaja', 'oga', 'madam', 'aunty', 'auntie', 'uncle', 'chief', 'dr', 'brother', 'sister', 'mr', 'mrs']);
  const out = wordsOf(text).filter((x) => keep.has(x) || !drop.has(x));
  return titleCase(out.join(' '));
}

function moneyWordsMeanAll(words: string[]) {
  return ['all', 'everything', 'full', 'fully', 'complete', 'completely', 'cleared', 'clear', 'whole', 'finish', 'finished'].some((x) => words.includes(x));
}
function moneyWordsMeanNone(words: string[]) {
  return words.includes('nothing') || words.includes('none') || words.includes('zero') || hasPhrase(words, ['no', 'money']) || hasPhrase(words, ['never', 'pay']) || hasPhrase(words, ['not', 'paid']) || hasPhrase(words, ['on', 'credit']);
}

function setNumber(c: Command, field: 'paid' | 'owed' | 'total' | 'amount', n: number) {
  c[field] = n;
  if (field === 'paid' || field === 'owed') {
    c.credit = false;
    c.paidInFull = false;
    c.paidFraction = null;
  }
}

// ─── Answering a question ───────────────────────────────────────────────────

/**
 * Applies an answer to the slot the question was about. Returns false when the
 * answer says nothing about it (then it is read as a correction instead).
 */
function applyToSlot(state: Pending, q: VoiceQuestion, text: string, ctx: EngineContext): boolean {
  const applied = fillSlot(state, q, text, ctx);
  // A number heard two ways is settled once the question about it is answered.
  const c = state.commands[q.slot.cmd];
  if (applied && c?.choices) {
    c.choices = c.choices.filter((x) => !(x.field === q.slot.field && x.item === q.slot.item));
    if (!c.choices.length) c.choices = undefined;
  }
  return applied;
}

function fillSlot(state: Pending, q: VoiceQuestion, text: string, ctx: EngineContext): boolean {
  const c = state.commands[q.slot.cmd];
  if (!c) return false;
  const item: CommandItem | undefined = q.slot.item !== undefined ? c.items[q.slot.item] : undefined;
  const toks = tokenize(text);
  const words = wordsOf(text);
  const option = q.options ? matchOption(text, q.options) : null;

  switch (q.slot.field) {
    case 'product': {
      if (!item) return false;
      if (option) {
        if (option.value === 'new') item.isNew = true;
        else {
          item.productId = option.value;
          const spoken = normalizeText(item.name);
          if (spoken) state.learned[spoken] = option.value;
        }
        return true;
      }
      const name = words.filter((x) => !FILLERS.has(x) && !['it', 'is', 'was', 'the', 'na', 'one'].includes(x)).join(' ');
      if (!name) return false;
      const pick = pickProduct(productCandidates(name, ctx.products, ctx.aliases));
      if (pick.clear) {
        item.productId = pick.clear.id;
        const spoken = normalizeText(item.name);
        if (spoken) state.learned[spoken] = pick.clear.id;
        return true;
      }
      item.name = name;
      item.productId = null;
      return true;
    }
    case 'person': {
      if (option) {
        if (option.value === 'new') c.personNew = true;
        else {
          c.personId = option.value.startsWith('name:') ? null : option.value;
          c.person = option.label.replace(/\s*\(.*\)$/, '');
        }
        return true;
      }
      const name = nameFrom(text);
      if (!name || plainNumber(toks, true) !== null) return false;
      c.person = name;
      c.personId = null;
      c.personNew = false;
      return true;
    }
    case 'supplier': {
      if (option) {
        if (option.value === 'new') {
          c.supplierId = null;
          c.accepted = [...(c.accepted ?? []), 'supplier_new'];
        } else {
          c.supplierId = option.value;
          c.supplier = option.label;
        }
        return true;
      }
      const name = nameFrom(text);
      if (!name) return false;
      c.supplier = name;
      c.supplierId = undefined;
      return true;
    }
    case 'quantity': {
      if (!item) return false;
      const n = plainNumber(toks);
      if (n === null || !(n > 0)) return false;
      item.quantity = n;
      // "How many cartons?" → the answer is in the product's own unit unless another is said.
      const unitTok = toks.find((t) => t.num === undefined && UNIT_SET.has(t.w));
      item.unit = unitTok ? unitTok.w : null;
      return true;
    }
    case 'price':
    case 'cost': {
      if (!item) return false;
      // "2,000 each, I go sell am 2,500": the cost, and the selling price in the same answer.
      if (option) {
        // Which of the two readings: it goes back where it was heard.
        const v = Number(option.value);
        if (item.unitPrice !== null) item.unitPrice = v;
        else item.lineTotal = v;
        return true;
      }
      const selling = q.slot.field === 'cost' ? sellingPriceIn(toks) : null;
      const n = plainNumber(selling ? toks.filter((t) => t !== selling.tok) : toks, true);
      if (n === null || !(n > 0)) return false;
      if (selling) item.sellingPrice = selling.value;
      if (words.includes('each') || words.includes('per') || words.includes('one') || q.slot.field === 'cost') {
        if (words.some((x) => ['all', 'total', 'together', 'everything'].includes(x))) {
          item.lineTotal = n;
          item.priceBasis = 'line';
          item.unitPrice = null;
        } else {
          item.unitPrice = n;
          item.lineTotal = null;
        }
      } else {
        item.lineTotal = n;
        item.unitPrice = null;
        item.priceBasis = words.some((x) => ['all', 'total', 'together', 'everything'].includes(x)) ? 'line' : undefined;
      }
      return true;
    }
    case 'selling_price': {
      if (!item) return false;
      const n = plainNumber(toks, true);
      if (n === null || !(n > 0)) return false;
      item.sellingPrice = n;
      return true;
    }
    case 'price_basis': {
      if (!item) return false;
      const v = option?.value ?? (words.some((x) => ['each', 'one', 'per', 'apiece', 'single'].includes(x)) ? 'each' : words.some((x) => ['all', 'total', 'together', 'everything', 'both', 'altogether'].includes(x)) ? 'line' : null);
      if (v !== 'each' && v !== 'line') return false;
      item.priceBasis = v;
      return true;
    }
    case 'total': {
      let v = option?.value ?? null;
      if (!v) {
        const n = plainNumber(toks, true);
        if (n === null) return false;
        v = String(n);
      }
      const accept = v.endsWith('!');
      const n = Number(v.replace('!', ''));
      if (!(n > 0)) return false;
      c.total = n;
      if (accept) c.accepted = [...(c.accepted ?? []), 'total_over'];
      // A total that doesn't fit what was paid and owed: what was owed is worked out again.
      if (c.paid !== null && c.owed !== null && Math.abs(c.paid + c.owed - n) > 0.5) c.owed = null;
      if (c.paid !== null && c.paid > n + 0.5) c.paid = null;
      if (c.owed !== null && c.owed > n + 0.5) c.owed = null;
      return true;
    }
    case 'discount': {
      // "no discount", "none", "remove it"
      const noDiscount = words.length > 0 && words.every((x) => ['no', 'not', 'any', 'discount', 'none', 'nothing', 'zero', 'remove', 'it', 'take', 'off', 'forget', 'the'].includes(x));
      if ((noDiscount || moneyWordsMeanNone(words)) && plainNumber(toks, true) === null) {
        c.discount = null;
        c.discountPercent = null;
        return true;
      }
      const n = plainNumber(toks, true);
      if (n === null) return false;
      if (words.includes('percent') || toks.some((t) => t.percent)) {
        c.discountPercent = n;
        c.discount = null;
      } else {
        c.discount = n;
        c.discountPercent = null;
      }
      return true;
    }
    case 'paid':
    case 'owed':
    case 'amount': {
      const field = q.slot.field;
      if (option) {
        setNumber(c, field, Number(option.value));
        return true;
      }
      if (field !== 'owed' && moneyWordsMeanAll(words) && plainNumber(toks, true) === null) {
        if (field === 'amount') c.paidInFull = true;
        else {
          c.paid = null;
          c.owed = null;
          c.paidInFull = true;
          c.credit = false;
        }
        return true;
      }
      if (field === 'paid' && moneyWordsMeanNone(words)) {
        c.paid = null;
        c.owed = null;
        c.credit = true;
        return true;
      }
      if (words.includes('half') && plainNumber(toks, true) === null) {
        c.paidFraction = 0.5;
        if (field === 'amount') c.amount = null;
        return true;
      }
      const n = plainNumber(toks, true);
      if (n === null) return false;
      setNumber(c, field, n);
      if (field === 'paid' && c.owed !== null) c.owed = null;
      if (field === 'owed' && c.paid !== null) c.paid = null;
      return true;
    }
    case 'split': {
      const parts = splitFrom(toks);
      if (!parts) return false;
      c.method = 'mixed';
      c.cashPart = parts.cash;
      c.transferPart = parts.transfer;
      return true;
    }
    case 'description': {
      if (option) {
        c.category = option.value as Command['category'];
        return true;
      }
      const useful = words.filter((x) => !FILLERS.has(x) && !['it', 'was', 'for', 'on', 'the', 'na', 'is', 'i', 'spent', 'paid', 'used', 'am'].includes(x));
      if (!useful.length) return false;
      const cat = useful.map((x) => EXPENSE_WORDS[x]).find(Boolean);
      if (cat) c.category = cat as Command['category'];
      c.description = titleCase(useful.join(' '));
      return true;
    }
    case 'action': {
      const v = (option?.value ?? actionFromWords(words)) as VoiceAction | null;
      if (!v) return false;
      switchAction(c, v);
      return true;
    }
    case 'which_number': {
      const n = c.unplaced?.[0];
      if (n === undefined) return false;
      let role = option?.value.split(':')[0] ?? null;
      if (!role) {
        if (words.some((x) => ['paid', 'pay', 'gave', 'deposit', 'collected'].includes(x))) role = 'paid';
        else if (words.some((x) => ['owe', 'owes', 'owing', 'balance', 'remain', 'remaining', 'debt', 'credit'].includes(x))) role = 'owed';
        else if (words.some((x) => ['each', 'one', 'per', 'price', 'unit', 'cost'].includes(x))) role = 'each';
        else if (words.some((x) => ['total', 'all', 'everything', 'together'].includes(x))) role = 'total';
      }
      if (!role) return false;
      c.unplaced = c.unplaced!.slice(1);
      if (role === 'paid') setNumber(c, 'paid', n);
      else if (role === 'owed') setNumber(c, 'owed', n);
      else if (role === 'total') c.total = n;
      else if (role === 'each') {
        const it = c.items.find((x) => x.unitPrice === null && x.lineTotal === null) ?? c.items[0];
        if (it) {
          it.unitPrice = n;
          it.lineTotal = null;
        }
      }
      return true;
    }
    case 'date':
    case 'due_date': {
      const d = findDates(toks, ctx.today)[0];
      if (!d) return false;
      if (q.slot.field === 'date') c.date = d.iso;
      else c.dueDate = d.futureIso ?? d.iso;
      return true;
    }
    case 'items': {
      const r = readUtterance(text, readCtx(ctx));
      const found = r.commands.flatMap((x) => x.items);
      if (!found.length) {
        const name = words.filter((x) => !FILLERS.has(x)).join(' ');
        if (!name) return false;
        c.items.push({ name, productId: null, quantity: null, unit: null, unitPrice: null, lineTotal: null, sellingPrice: null });
        return true;
      }
      c.items.push(...found);
      const extra = r.commands[0];
      if (extra) mergeMoney(c, extra);
      return true;
    }
  }
  return false;
}

const UNIT_SET = new Set(['piece', 'pieces', 'carton', 'cartons', 'pack', 'packs', 'bag', 'bags', 'bottle', 'bottles', 'tin', 'tins', 'dozen', 'dozens', 'kg', 'kilo', 'kilos', 'litre', 'litres', 'yard', 'yards', 'crate', 'crates', 'box', 'boxes']);

function splitFrom(toks: Tok[]): { cash: number | null; transfer: number | null } | null {
  let cash: number | null = null;
  let transfer: number | null = null;
  const nums: number[] = [];
  toks.forEach((t, i) => {
    if (t.num === undefined) return;
    nums.push(t.num);
    const around = [toks[i - 1]?.w, toks[i + 1]?.w, toks[i + 2]?.w, toks[i - 2]?.w];
    if (around.slice(0, 2).some((w) => w && CASH_WORDS.has(w))) cash = t.num;
    else if (around.some((w) => w && (TRANSFER_WORDS.has(w) || POS_WORDS.has(w)))) transfer = t.num;
    else if (around.some((w) => w && CASH_WORDS.has(w))) cash = t.num;
  });
  if (cash === null && transfer === null) {
    if (nums.length === 2) return { cash: nums[0], transfer: nums[1] };
    return null;
  }
  return { cash, transfer };
}

function actionFromWords(words: string[]): VoiceAction | null {
  if (words.some((x) => ['sale', 'sold', 'sell', 'bought', 'buy', 'buying', 'purchased'].includes(x)) && !words.includes('stock')) return 'sale';
  if (words.some((x) => ['stock', 'restock', 'goods', 'supplier', 'supply', 'delivered'].includes(x))) return 'add_stock';
  if (words.some((x) => ['spent', 'spend', 'expense', 'expenses', 'used'].includes(x))) return 'expense';
  if (words.some((x) => ['paid', 'pay', 'payment', 'repaid', 'settled'].includes(x))) return 'debt_payment';
  if (words.some((x) => ['owe', 'owes', 'owing', 'debt', 'credit', 'borrowed', 'loan'].includes(x))) return 'new_debt';
  return null;
}

/** Changes a command's kind and moves its one amount to where the new kind keeps it. */
function switchAction(c: Command, action: VoiceAction) {
  const n = c.amount ?? c.paid ?? c.owed ?? c.total ?? c.unplaced?.[0] ?? null;
  c.action = action;
  c.unplaced = undefined;
  if (action === 'sale' || action === 'add_stock') {
    if (n !== null && c.paid === null && c.total === null && !c.items.length) c.total = n;
    c.amount = null;
  } else {
    c.amount = n;
    c.paid = null;
    c.owed = null;
    c.total = null;
  }
}

/** Money facts from a later sentence, laid over the pending command. */
function mergeMoney(c: Command, x: Command) {
  if (x.paid !== null) {
    c.paid = x.paid;
    if (x.owed === null) c.owed = null;
    c.credit = false;
    c.paidInFull = false;
    c.paidFraction = null;
  }
  if (x.owed !== null) {
    c.owed = x.owed;
    if (x.paid === null) c.paid = null;
    c.credit = false;
    c.paidInFull = x.paidInFull;
    c.paidFraction = null;
  }
  if (x.credit) {
    c.credit = true;
    c.paid = x.paid;
    c.paidInFull = false;
    c.owed = null;
  }
  if (x.paidInFull && x.owed === null) {
    c.paidInFull = true;
    c.credit = false;
    c.paid = null;
    c.owed = null;
  }
  if (x.paidFraction !== null) {
    c.paidFraction = x.paidFraction;
    c.paid = null;
    c.owed = null;
  }
  for (const k of ['total', 'discount', 'discountPercent', 'method', 'cashPart', 'transferPart', 'dueDate', 'date', 'note'] as const) {
    if (x[k] !== null) (c as Record<typeof k, unknown>)[k] = x[k];
  }
  if (x.account) {
    c.account = x.account;
    c.accountId = x.accountId ?? null;
  }
  if (x.discount !== null) c.discountPercent = null;
  if (x.discountPercent !== null) c.discount = null;
  if (x.amount !== null && (c.action === 'new_debt' || c.action === 'debt_payment' || c.action === 'expense')) c.amount = x.amount;
}

/**
 * A correction said in a later turn ("no, 3 bottles", "make it Dell charger",
 * "she owes 2k not 1k", "Ada Nwosu", "add 2 Fanta"): laid over the command it
 * is about. Returns false when it says nothing that could be applied.
 */
function applyCorrection(state: Pending, text: string, ctx: EngineContext): boolean {
  const r = readUtterance(text, readCtx(ctx));
  const words = wordsOf(text);
  const target = state.question ? state.commands[state.question.slot.cmd] : state.commands[state.commands.length - 1];
  if (!target) return false;
  const x = r.commands[0];
  let changed = false;
  if (x) {
    // A whole new record of another kind with goods: added, not merged ("also sold 2 Coke").
    if (x.action && x.action !== target.action && (x.items.length || x.amount !== null) && (words.includes('also') || words.includes('and') || words.includes('another'))) {
      state.commands.push(cloneCommand(x));
      return true;
    }
    const adding = words.some((w) => ['add', 'also', 'plus', 'another', 'extra'].includes(w));
    for (const it of x.items) {
      const same = target.items.find((y) => (it.productId && y.productId === it.productId) || normalizeText(y.name) === normalizeText(it.name));
      if (same) {
        if (it.quantity !== null) same.quantity = it.quantity;
        if (it.unit !== null) same.unit = it.unit;
        if (it.unitPrice !== null) {
          same.unitPrice = it.unitPrice;
          same.lineTotal = null;
        }
        if (it.lineTotal !== null) {
          same.lineTotal = it.lineTotal;
          same.unitPrice = null;
          same.priceBasis = it.priceBasis;
        }
        if (it.sellingPrice !== null) same.sellingPrice = it.sellingPrice;
      } else if (!adding && target.items.length === 1 && x.items.length === 1) {
        const old = target.items[0];
        target.items[0] = { ...it, quantity: it.quantity ?? old.quantity, unit: it.unit ?? (it.quantity === null ? old.unit : null) };
      } else target.items.push({ ...it });
      changed = true;
    }
    if (x.person && !(target.action === 'add_stock')) {
      target.person = x.person;
      target.personId = x.personId;
      target.personNew = false;
      changed = true;
    }
    if (x.supplier && target.action === 'add_stock') {
      target.supplier = x.supplier;
      target.supplierId = undefined;
      changed = true;
    }
    const before = JSON.stringify(target);
    mergeMoney(target, x);
    if (x.category) target.category = x.category;
    if (x.description && target.action === 'expense') target.description = x.description;
    if (JSON.stringify(target) !== before) changed = true;
  }
  if (!changed) {
    // "make it 3", "3 not 2", "no, three": a lone small number is the quantity of the only item.
    const toks = tokenize(text);
    const n = plainNumber(toks);
    const only = target.items.length === 1 ? target.items[0] : null;
    // A bigger number is a count only when it is far below the price ("make it 60" HP chargers, not "make it 500" Coke).
    const p = only?.productId ? ctx.products.find((x) => x.id === only.productId) : undefined;
    const price = p ? (target.action === 'add_stock' ? p.costPrice : p.sellingPrice) : 0;
    const count = n !== null && Number.isInteger(n) && (n < 50 || (price > 0 && n <= 1000 && n < price * 0.2));
    if (n !== null && only && count && !toks.some((t) => t.money)) {
      only.quantity = n;
      changed = true;
    }
  }
  // A number with no role: asked about ("You said 5,000. What was it?").
  if (!changed && x?.unplaced?.length) {
    target.unplaced = [...x.unplaced];
    changed = true;
  }
  return changed;
}

/** The user's reply while a question is open, or a correction at the review step. */
export function answerTurn(state: Pending, text: string, ctx: EngineContext): Turn {
  if (isCancel(text)) return { status: 'cancelled' };
  const next: Pending = { ...state, commands: state.commands.map(cloneCommand), said: [...state.said, text], learned: { ...state.learned } };
  const trimmed = text.trim();
  if (!trimmed) {
    if (state.question) return { status: 'ask', state: next, question: state.question };
    return rebuild(next, ctx);
  }
  const words = wordsOf(text);
  const q = state.question;
  let applied = false;
  if (q) {
    // A plain yes/no to a two-way question picks the first / second option.
    if (q.options?.length === 2 && words.length <= 2 && (words.every((w) => YES.has(w)) || words.every((w) => NO.has(w)))) {
      applied = applyToSlot(next, q, words.every((w) => YES.has(w)) ? 'first' : 'second', ctx);
    }
    if (!applied) applied = applyToSlot(next, q, text, ctx);
    // Anything else said in the same answer ("two, and he paid 20k").
    if (applied && hasMoneyCue(words) && !['paid', 'owed', 'amount', 'split', 'total'].includes(q.slot.field)) {
      const extra = readUtterance(text, readCtx(ctx)).commands[0];
      if (extra) mergeMoney(next.commands[q.slot.cmd], extra);
    }
    // "4k transfer": how it was paid, said along with the answer.
    const cmd = next.commands[q.slot.cmd];
    if (applied && cmd && cmd.method === null && !['method', 'split'].includes(q.slot.field)) {
      const kinds = [CASH_WORDS, TRANSFER_WORDS, POS_WORDS].map((set) => words.some((x) => set.has(x)));
      if (kinds.filter(Boolean).length === 1) cmd.method = kinds[0] ? 'cash' : kinds[1] ? 'transfer' : 'pos';
    }
  }
  if (!applied) applied = applyCorrection(next, text, ctx);
  if (!applied) {
    if (q) {
      const again: VoiceQuestion = { ...q, text: q.text.startsWith('Sorry') ? q.text : `Sorry, I didn't get that. ${q.text}` };
      return { status: 'ask', state: { ...next, question: again, asked: next.asked + 1 }, question: again };
    }
    return { status: 'unsupported', state: next, message: "I couldn't tell what to change. Edit it on the card, or say it again." };
  }
  return rebuild({ ...next, question: null }, ctx);
}

/** A tap on one of the question's options. */
export function chooseOption(state: Pending, value: string, ctx: EngineContext): Turn {
  const q = state.question;
  if (!q) return rebuild(state, ctx);
  const option = q.options?.find((o) => o.value === value);
  if (!option) return { status: 'ask', state, question: q };
  const idx = q.options!.indexOf(option);
  const next: Pending = { ...state, commands: state.commands.map(cloneCommand), learned: { ...state.learned } };
  const ordinal = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][idx] ?? option.label;
  applyToSlot(next, q, ordinal, ctx);
  return rebuild({ ...next, question: null }, ctx);
}

function hasMoneyCue(words: string[]) {
  return words.some((w) => MONEY_CUES.has(w) || ['credit', 'later', 'tomorrow', 'friday', 'monday', 'transfer', 'cash', 'pos'].includes(w));
}

/** A blank command of one kind (for "type instead" with a chosen kind). */
export const blankCommand = (action: VoiceAction) => emptyCommand({ action });

// ─── Edits made on the card ─────────────────────────────────────────────────

/**
 * A box edited on the card, written back into the pending commands, so a
 * correction said afterwards ("make it 2") builds on what the card shows
 * instead of on the first sentence. Values the card took from the product list
 * or worked out stay unset, so they are worked out again.
 */
export function withCardEdit(state: Pending, index: number, draft: VoiceDraft): Pending {
  const prev = state.commands[index];
  if (!prev) return state;
  const commands = state.commands.map(cloneCommand);
  commands[index] = commandFromDraft(draft, prev);
  return { ...state, commands };
}

/** A card removed before saving: its command goes too, so a later correction doesn't bring it back. */
export function withoutCard(state: Pending, index: number): Pending {
  return { ...state, commands: state.commands.filter((_, i) => i !== index).map(cloneCommand) };
}

function commandFromDraft(d: VoiceDraft, prev: Command): Command {
  const c = cloneCommand(prev);
  c.unplaced = undefined;
  c.choices = undefined;
  c.total = null;
  c.paidFraction = null;
  c.paidInFull = false;
  c.credit = false;
  c.paid = null;
  c.owed = null;
  const person = (p: { id?: string; name: string; isNew: boolean } | null) => {
    c.person = p?.name ?? null;
    c.personId = p?.id ?? null;
    if (p?.isNew) c.personNew = true;
  };
  const method = (m: PayDraft) => {
    if (!m.paymentAssumed) c.method = m.paymentMethod;
    // As on the card: the cash part is kept and the transfer part is the rest, so a
    // later "make it 2" moves the extra money to transfer instead of asking again.
    c.cashPart = m.paymentMethod === 'mixed' ? m.cashAmount ?? null : null;
    c.transferPart = null;
    // The account picked on the card. Words heard that fit no one account are kept (the card
    // still asks to pick it) until an account is picked, or the payment becomes cash.
    if (m.account) {
      c.account = m.account.name;
      c.accountId = m.account.id;
    } else if (c.accountId || m.paymentMethod === 'cash') {
      c.account = null;
      c.accountId = null;
    }
  };
  switch (d.kind) {
    case 'sale': {
      c.action = 'sale';
      c.items = d.lines.map((l, i) => {
        const was = prev.items[i] ?? emptyItemFor(l.name);
        return {
          ...was,
          name: was.name || l.name,
          productId: l.productId,
          quantity: was.quantity === null && l.quantity === 1 ? null : l.quantity,
          unit: was.unit === null && l.stockFactor === 1 ? null : l.unit,
          unitPrice: l.priceFrom === 'catalogue' ? null : l.unitPrice,
          lineTotal: null,
          priceBasis: undefined,
        };
      });
      person(d.customer);
      c.discount = d.discount > 0 ? d.discount : null;
      c.discountPercent = null;
      if (d.owedFrom === 'said') c.owed = d.amountOwed;
      else if (d.paidFrom === 'said') c.paid = d.amountPaid;
      else if (d.amountOwed > 0 && d.amountPaid <= 0) c.credit = true;
      else if (d.amountOwed > 0) c.owed = d.amountOwed;
      method(d);
      c.dueDate = d.dueDate ?? null;
      c.date = d.date ?? null;
      c.note = d.note ?? prev.note;
      return c;
    }
    case 'add_stock': {
      c.action = 'add_stock';
      c.items = d.lines.map((l, i) => {
        const was = prev.items[i] ?? emptyItemFor(l.name);
        return {
          ...was,
          name: was.name || l.name,
          productId: l.productId ?? null,
          isNew: l.isNew || undefined,
          quantity: l.quantity,
          unitPrice: l.costFrom === 'catalogue' ? null : l.unitCost,
          lineTotal: null,
          priceBasis: undefined,
          sellingPrice: l.sellingFrom === 'catalogue' ? null : l.sellingPrice,
        };
      });
      c.supplier = d.supplier ?? null;
      c.supplierId = d.supplierId ?? null;
      if (d.paidFrom === 'said') c.paid = d.amountPaid;
      else if (d.amountOwed > 0) c.owed = d.amountOwed;
      c.date = d.date ?? null;
      return c;
    }
    case 'new_debt':
      c.action = 'new_debt';
      person(d.customer);
      c.amount = d.amount;
      c.dueDate = d.dueDate ?? null;
      c.note = d.note ?? prev.note;
      return c;
    case 'debt_payment':
      c.action = 'debt_payment';
      person(d.customer);
      c.amount = d.amount;
      method(d);
      return c;
    case 'expense':
      c.action = 'expense';
      c.amount = d.amount;
      c.category = d.category as Command['category'];
      c.description = d.description;
      method(d);
      c.date = d.date ?? null;
      return c;
  }
}

type PayDraft = { paymentMethod: Command['method'] & string; paymentAssumed: boolean; cashAmount?: number; transferAmount?: number; account?: { id: string; name: string } | null };
const emptyItemFor = (name: string): CommandItem => emptyItem({ name });
