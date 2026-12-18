// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: matching what was said to the shop's records
//
// Speech-to-text mangles names ("HP charger" → "H P charger", "agbada" →
// "a gbada", "Indomie" → "indomi"), so names are compared word by word with
// letter-triple similarity, split letters are joined, and plurals match.
// A match is only "clear" when nothing else fits as well; otherwise the
// caller asks which one. No imports outside this folder.
// ============================================================

import { TITLES } from './lexicon';
import { normalizeText } from './text';

export interface EngineProduct {
  id: string;
  name: string;
  unit: string;
  sellingPrice: number;
  costPrice: number;
  isService: boolean;
  /** In the product's own unit at the current branch; null for services. */
  stock: number | null;
}

export interface EnginePerson {
  id: string;
  name: string;
}

export interface Candidate<T> {
  item: T;
  score: number;
  /** Share of the stored name's words that were said. */
  covers: number;
}

/** A size in a product name ("50cl", "500g", "20000mAh"); people rarely say them. */
const SIZE = /^\d+(\.\d+)?(cl|ml|kg|kgs|g|gm|gms|l|ltr|ltrs|litre|litres|gb|mb|tb|mah|w|v|cm|mm|in|inch|ft|pcs|pc|x|pack|pk)?$/;
const SOFT = new Set(['the', 'a', 'an', 'of', 'big', 'small', 'medium', 'large', 'new', 'fresh', 'that', 'this', 'those', 'these', 'one', 'ones', 'type', 'kind', 'brand', 'original', 'local', 'foreign']);

function trigrams(word: string): Set<string> {
  const padded = `  ${word} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** 1 for the same word, ~0.6–0.9 for a near miss, 0 for unrelated words. */
export function wordSim(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const sa = singular(a);
  const sb = singular(b);
  if (sa === sb) return 0.97;
  if (a.length < 2 || b.length < 2) return 0;
  // A clear start of a longer word ("indom" / "indomie", "maltin" / "maltina")
  if (sa.length >= 4 && sb.startsWith(sa)) return 0.88;
  if (sb.length >= 4 && sa.startsWith(sb)) return 0.88;
  // One vowel dropped or added ("pek" / "peak", "milo" / "miilo"), not swapped ("coke" / "cake").
  if (Math.abs(sa.length - sb.length) === 1 && sa[0] === sb[0] && Math.min(sa.length, sb.length) >= 3) {
    const [short, long] = sa.length < sb.length ? [sa, sb] : [sb, sa];
    // A three-letter word ("ben" / "bean") is support inside a longer name, never enough alone.
    for (let i = 1; i < long.length; i++) if ('aeiou'.includes(long[i]) && long.slice(0, i) + long.slice(i + 1) === short) return short.length >= 4 ? 0.88 : 0.84;
  }
  const dice = trigramDice(sa, sb);
  // Same stem, different ending ("charger" / "charging", "printer" / "printing").
  let common = 0;
  while (common < sa.length && common < sb.length && sa[common] === sb[common]) common++;
  if (common >= 5 && common / Math.min(sa.length, sb.length) >= 0.7) return Math.max(dice, 0.8);
  // A letter dropped or swapped in a longer word ("chager", "agbadda"): edit distance.
  if (sa.length >= 5 && sb.length >= 5) return Math.max(dice, 1 - editDistance(sa, sb) / Math.max(sa.length, sb.length) - 0.02);
  return dice;
}

function trigramDice(a: string, b: string) {
  const ta = trigrams(a);
  const tb = trigrams(b);
  let common = 0;
  ta.forEach((t) => {
    if (tb.has(t)) common += 1;
  });
  return (2 * common) / (ta.size + tb.size);
}

function editDistance(a: string, b: string) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

function singular(w: string) {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** Joins letters that speech-to-text split apart: "h p charger" → "hp charger". */
export function joinLetters(words: string[]): string[] {
  const out: string[] = [];
  let run = '';
  for (const w of words) {
    if (w.length === 1 && /[a-z0-9]/.test(w) && w !== 'a') run += w;
    else {
      if (run) out.push(run);
      run = '';
      out.push(w);
    }
  }
  if (run) out.push(run);
  return out;
}

export function nameWords(name: string): string[] {
  return joinLetters(normalizeText(name).split(' ')).filter((w) => w && !SIZE.test(w));
}

function spokenWords(spoken: string | string[]): string[] {
  const words = Array.isArray(spoken) ? spoken : normalizeText(spoken).split(' ');
  return joinLetters(words.filter(Boolean)).filter((w) => !SOFT.has(w) && !SIZE.test(w));
}

const compact = (words: string[]) => words.join('');

/**
 * How well the words said fit a stored name. Every word said must be found in
 * the name (it may leave out name words: "rice" fits "Golden Penny Rice 50kg").
 */
export function fit(spoken: string[], name: string): { score: number; covers: number } | null {
  const said = spokenWords(spoken);
  const stored = nameWords(name);
  if (!said.length || !stored.length) return null;
  // Speech-to-text splits words ("a gbada", "in domie", "7 up"): compare without
  // spaces too, keeping small words that may be a piece of the name.
  const withSmall = joinLetters(spoken.filter(Boolean)).filter((w) => !SIZE.test(w) || /^\d+$/.test(w));
  const storedAll = joinLetters(normalizeText(name).split(' ')).filter((w) => w && (!SIZE.test(w) || /^\d+$/.test(w)));
  const compactScore = Math.max(
    trigramDice(compact(said), compact(stored)),
    withSmall.length > 1 ? trigramDice(compact(withSmall), compact(storedAll)) : 0,
    withSmall.length > 1 ? trigramDice(compact(withSmall), compact(stored)) : 0,
  );
  if (compactScore >= 0.86 && (said.length > 1 || withSmall.length > 1)) return { score: compactScore, covers: 1 };
  // One stored word said in pieces ("in domie" → Indomie).
  const piecesScore = withSmall.length > 1 ? Math.max(...stored.map((w) => trigramDice(compact(withSmall), w))) : 0;
  const pieces = piecesScore >= 0.86 ? { score: piecesScore, covers: 1 / stored.length } : null;
  const used = new Set<number>();
  let total = 0;
  for (const s of said) {
    let best = 0;
    let at = -1;
    stored.forEach((n, k) => {
      if (used.has(k)) return;
      const v = wordSim(s, n);
      if (v > best) {
        best = v;
        at = k;
      }
    });
    // Two said words may make one stored word ("pure water" vs "purewater")
    if (best < 0.75) return pieces;
    used.add(at);
    total += best;
  }
  return { score: total / said.length, covers: used.size / stored.length };
}

/** Products that fit the words, best first. */
export function productCandidates(
  spoken: string | string[],
  products: EngineProduct[],
  aliases: Record<string, string> = {},
): Candidate<EngineProduct>[] {
  const said = spokenWords(spoken);
  if (!said.length) return [];
  const key = said.join(' ');
  const aliased = aliases[key] ? products.find((p) => p.id === aliases[key]) : undefined;
  if (aliased) return [{ item: aliased, score: 1.2, covers: 1 }];
  const raw = Array.isArray(spoken) ? spoken : normalizeText(spoken).split(' ');
  const out: Candidate<EngineProduct>[] = [];
  for (const p of products) {
    const f = fit(raw, p.name);
    if (f) out.push({ item: p, score: f.score, covers: f.covers });
  }
  return out.sort((a, b) => b.score - a.score || b.covers - a.covers || nameWords(a.item.name).length - nameWords(b.item.name).length);
}

/**
 * The one product the words clearly mean, or the ones they could mean.
 * "coke" means "Coke 50cl" rather than "Coke Zero 50cl" (it names all of it);
 * "charger" fits "HP Charger" and "Dell Charger" equally, so both come back.
 */
export function pickProduct(cands: Candidate<EngineProduct>[]): { clear: EngineProduct | null; options: EngineProduct[] } {
  if (!cands.length) return { clear: null, options: [] };
  const top = cands[0];
  const rivals = cands.filter((c) => c !== top && c.score >= top.score - 0.06);
  if (!rivals.length) return { clear: top.item, options: [top.item] };
  // A name that is all of what was said beats one that has more words.
  const best = [top, ...rivals].sort((a, b) => b.covers - a.covers || b.score - a.score);
  if (best[0].covers - best[1].covers >= 0.2 && best[0].covers >= 0.99) return { clear: best[0].item, options: [best[0].item] };
  return { clear: null, options: best.map((c) => c.item).slice(0, 4) };
}

// ─── People ─────────────────────────────────────────────────────────────────

const coreWords = (ws: string[]) => ws.filter((w) => !TITLES.has(w));

/**
 * How well a stored person name fits what was said (0..1). Titles matter
 * ("Mama Tunde" is not "Tunde Bakare"), but a missing title costs little.
 */
export function personFit(name: string, said: string): number {
  const a = joinLetters(normalizeText(name).split(' ').filter(Boolean));
  const b = joinLetters(normalizeText(said).split(' ').filter(Boolean));
  if (!a.length || !b.length) return 0;
  const ca = coreWords(a);
  const cb = coreWords(b);
  if (!ca.length || !cb.length) {
    if (normalizeText(name) === normalizeText(said)) return 1;
    // Only a title was said ("Alhaji", "Mama"): it fits people called that.
    if (!cb.length && b.every((w) => a.includes(w))) return 0.85;
    return 0;
  }
  if (compact(ca) === compact(cb)) return 1;
  const perSaid = cb.map((w) => Math.max(...ca.map((x) => wordSim(w, x))));
  let score = perSaid.reduce((n, s) => n + s, 0) / perSaid.length;
  const titleA = a.filter((w) => TITLES.has(w)).join(' ');
  const titleB = b.filter((w) => TITLES.has(w)).join(' ');
  if (titleA && titleB && titleA !== titleB) score -= 0.4;
  // "Mama Tundey" is not Tunde Bakare; "Tunde" may still be Mama Tunde.
  else if (titleB && !titleA) score -= 0.15;
  else if (titleA && !titleB) score -= 0.05;
  return score;
}

export function personCandidates<T extends EnginePerson>(said: string, people: T[]): Candidate<T>[] {
  return people
    .map((p) => ({ item: p, score: personFit(p.name, said), covers: 1 }))
    .filter((c) => c.score >= 0.72)
    .sort((x, y) => y.score - x.score);
}

/** The person clearly meant, the ones that could be meant, or neither (a new name). */
export function pickPerson<T extends EnginePerson>(said: string, people: T[]): { clear: T | null; options: T[] } {
  const exact = people.filter((p) => normalizeText(p.name) === normalizeText(said));
  if (exact.length === 1) return { clear: exact[0], options: exact };
  const cands = personCandidates(said, people);
  if (!cands.length) return { clear: null, options: [] };
  const close = cands.filter((c) => c.score >= cands[0].score - 0.08);
  if (close.length === 1 && cands[0].score >= 0.82) return { clear: cands[0].item, options: [cands[0].item] };
  return { clear: null, options: close.slice(0, 4).map((c) => c.item) };
}

/** True when the words could be the start of a known person's name. */
export function isKnownPersonWord(word: string, people: EnginePerson[]): boolean {
  return people.some((p) => joinLetters(normalizeText(p.name).split(' ')).some((w) => !TITLES.has(w) && wordSim(w, word) >= 0.86));
}
