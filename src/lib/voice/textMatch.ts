// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - name matching shared by the voice-agent function and the app
// (plain TypeScript, no imports).
// ============================================================

export const normalizeText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function trigrams(word: string): Set<string> {
  const padded = `  ${word} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** Dice similarity of letter triples: 1 for the same word, ~0.5 for a near miss ("indomie"/"indomi"). */
export function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let common = 0;
  ta.forEach((t) => {
    if (tb.has(t)) common += 1;
  });
  return (2 * common) / (ta.size + tb.size);
}

const STOP = new Set([
  'the', 'and', 'for', 'of', 'a', 'an', 'to', 'i', 'me', 'my', 'na', 'don', 'dey', 'go', 'e', 'she', 'he', 'am',
  'sell', 'sold', 'buy', 'bought', 'pay', 'paid', 'cash', 'transfer', 'each', 'one', 'two', 'three', 'with',
  'mama', 'papa', 'mr', 'mrs', 'madam', 'oga', 'aunty', 'uncle', 'iya', 'baba',
]);

const TITLES = new Set(['mama', 'papa', 'mr', 'mrs', 'madam', 'oga', 'aunty', 'auntie', 'uncle', 'iya', 'baba', 'alhaji', 'chief']);

export function spokenWords(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

/**
 * How well a stored name matches what was said, about 0..1.35. Each word of
 * the stored name is compared with its best spoken word; the best two count.
 * Sizes and numbers ("50kg", "50cl") are ignored, since people rarely say them.
 */
export function nameScore(name: string, spoken: string[]): number {
  const words = normalizeText(name)
    .split(' ')
    .filter((w) => w.length >= 2 && !/^\d+[a-z]*$/.test(w) && !TITLES.has(w));
  if (words.length === 0 || spoken.length === 0) return 0;
  const best = words.map((w) => Math.max(...spoken.map((s) => wordSimilarity(w, s))));
  best.sort((x, y) => y - x);
  // A second word counts only when it really matches something said.
  const second = best[1] ?? 0;
  return best[0] + (second >= 0.5 ? 0.35 * second : 0);
}

/**
 * Person names: titles matter ("Mama Tunde" is not "Tunde"), so they are
 * compared as well, but a missing title only costs a little.
 */
export function personScore(name: string, said: string): number {
  const a = normalizeText(name).split(' ').filter(Boolean);
  const b = normalizeText(said).split(' ').filter(Boolean);
  if (!a.length || !b.length) return 0;
  const core = (ws: string[]) => ws.filter((w) => !TITLES.has(w));
  const ca = core(a);
  const cb = core(b);
  if (!ca.length || !cb.length) return normalizeText(name) === normalizeText(said) ? 1 : 0;
  // Every word said must find a partner in the stored name.
  const perSaid = cb.map((w) => Math.max(...ca.map((x) => wordSimilarity(w, x))));
  let score = perSaid.reduce((n, s) => n + s, 0) / perSaid.length;
  const titleA = a.filter((w) => TITLES.has(w)).join(' ');
  const titleB = b.filter((w) => TITLES.has(w)).join(' ');
  if (titleA && titleB && titleA !== titleB) score -= 0.4;
  else if (titleA !== titleB) score -= 0.08;
  return score;
}

/**
 * Items whose names resemble what was said come first (best first); the rest
 * keep the order they were given in (the app sends recently used ones first).
 */
export function rankByName<T extends { name: string }>(items: T[], text: string, limit: number): T[] {
  const spoken = spokenWords(text);
  const scored = items.map((item, index) => ({ item, index, score: nameScore(item.name, spoken) }));
  const named = scored.filter((s) => s.score >= 0.5).sort((a, b) => b.score - a.score);
  const rest = scored.filter((s) => s.score < 0.5);
  return [...named, ...rest].slice(0, limit).map((s) => s.item);
}
