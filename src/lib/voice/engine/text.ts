// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: words and numbers
//
// Turns a transcript into tokens, joining spoken numbers into one token each:
// "two thousand five hundred naira" → 2500 (money), "1.5k" → 1500 (money),
// "N1,000" → 1000 (money), "one hundred and fifty" → 150, "nine fifty" → 950,
// "fifteen hundred" → 1500, "10%" → 10 (percent), "15th" → 15 (ordinal).
// Speech-to-text splits words ("H P charger", "a gbada"); matching handles
// that, not this file. No imports: unit-tested from Node.
// ============================================================

export interface Tok {
  /** Position in the token list. */
  i: number;
  /** The word as said (lowercase, punctuation removed). */
  w: string;
  /** A number phrase's value. */
  num?: number;
  /** Other values the phrase could mean ("one-five": 1,500 or 15,000). */
  alts?: number[];
  /** Said with naira, ₦, N, k or m: certainly money. */
  money?: boolean;
  percent?: boolean;
  ordinal?: boolean;
  /** "half", "quarter" said on their own. */
  frac?: boolean;
  /** The words the number was read from. */
  said?: string;
  /** A comma, full stop or "then" came right before this token. */
  pause?: boolean;
}

const UNITS: Record<string, number> = {
  zero: 0, nil: 0,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  // Common speech-to-text spellings
  tree: 3, fiftin: 15, fourty: 40,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const FRACTIONS: Record<string, number> = { half: 0.5, quarter: 0.25 };
const MONEY_AFTER = new Set(['naira', 'nairas', 'ngn', 'bucks']);

const isWordNumber = (w: string) => w in UNITS || w in TENS;
const isDigits = (w: string) => /^\d+(\.\d+)?$/.test(w);

/** Lowercases and separates the pieces numbers are made of. */
function prepare(text: string): string {
  return (
    ` ${text} `
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/₦\s*/g, ' naira_before ')
      // "N1,000", "n 500": naira before the number ("M200" is ₦200 misheard by speech-to-text)
      .replace(/(^|[\s(])[nm]\s?(?=\d)/g, '$1 naira_before ')
      .replace(/(\d),(?=\d{3}\b)/g, '$1')
      .replace(/(\d),(?=\d{3}\b)/g, '$1')
      .replace(/(\d)\s*(k|m)\b/g, '$1 $2_suffix ')
      .replace(/(\d)\s*(%|percent|per cent)/g, '$1 percent_suffix ')
      .replace(/(\d)(st|nd|rd|th)\b/g, '$1 ordinal_suffix ')
      .replace(/(\d)\s*naira\b/g, '$1 naira')
      // "one-five" is kept as one piece so it can be read both ways
      .replace(/\b([a-z]+)-([a-z]+)\b/g, (m, a, b) => (isWordNumber(a) && isWordNumber(b) && UNITS[a] < 10 && UNITS[b] < 10 ? `${a}_dash_${b}` : `${a} ${b}`))
      // Letters stuck to digits ("2bags", "5cartons") are two words; sizes ("50cl") stay.
      .replace(/(\d)(?!(?:cl|ml|kg|g|l|ltr|cm|mm|ft|in|gb|mb|v|w|mah)\b)([a-z]{2,})/g, '$1 $2')
      .replace(/[,;:!?]+/g, ' _pause_ ')
      .replace(/\.(?!\d)/g, ' _pause_ ')
      .replace(/[^a-z0-9._'%\s]+/g, ' ')
      // "he'll" is "he will", not a name "Hell"; "didn't" is "did not".
      .replace(/\bwon't\b/g, 'will not')
      .replace(/\bcan't\b/g, 'can not')
      .replace(/\b([a-z]+)n't\b/g, '$1 not')
      .replace(/\b([a-z]+)'ll\b/g, '$1 will')
      .replace(/\b([a-z]+)'ve\b/g, '$1 have')
      .replace(/\b([a-z]+)'re\b/g, '$1 are')
      .replace(/\b([a-z]+)'d\b/g, '$1 would')
      .replace(/\bi'm\b/g, 'i am')
      // "a pair of", "a couple of": two
      .replace(/\b(?:a )?(?:pair|couple) of\b/g, ' 2 ')
      .replace(/'s\b/g, '')
      .replace(/'/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

interface Raw {
  w: string;
  pause: boolean;
}

function rawWords(text: string): Raw[] {
  const out: Raw[] = [];
  let pause = false;
  for (const w of prepare(text).split(' ')) {
    if (!w) continue;
    if (w === '_pause_' || w === '.') {
      pause = true;
      continue;
    }
    out.push({ w, pause });
    pause = false;
  }
  return out;
}

/**
 * Reads a run of number words. Returns the value and how many words were
 * used, or null if the run doesn't start with a number.
 */
function readNumber(words: string[], start: number, pauses?: boolean[]): { value: number; used: number; alts?: number[] } | null {
  let total = 0;
  let current = 0;
  let seen = false;
  let used = 0;
  let lastKind: 'unit' | 'ten' | 'digit' | 'scale' | 'hundred' | null = null;
  let lastScale = 0;
  let decimalNext = false;
  for (let k = start; k < words.length; k++) {
    const w = words[k];
    // A pause ends the number: "paid 5k, 2k cash" is 5,000 then 2,000.
    if (k > start && pauses?.[k]) break;
    if (decimalNext) {
      // "two point five"
      const d = w in UNITS ? UNITS[w] : isDigits(w) ? Number(w) : null;
      if (d === null || d > 9) break;
      current += d / 10;
      used = k - start + 1;
      decimalNext = false;
      lastKind = 'digit';
      continue;
    }
    if (w === 'point' && seen && (lastKind === 'unit' || lastKind === 'digit')) {
      decimalNext = true;
      continue;
    }
    if (isDigits(w)) {
      if (seen && lastKind !== 'scale' && lastKind !== 'hundred') break; // "300 5" are two numbers
      if (seen && lastKind === 'scale' && Number(w) >= lastScale) break;
      current += Number(w);
      seen = true;
      lastKind = 'digit';
      used = k - start + 1;
      continue;
    }
    if (w in UNITS) {
      if (lastKind === 'unit' || lastKind === 'digit') break;
      if (lastKind === 'ten' && UNITS[w] >= 10) break;
      current += UNITS[w];
      seen = true;
      lastKind = 'unit';
      used = k - start + 1;
      continue;
    }
    if (w in TENS) {
      if (lastKind === 'ten') break;
      if (lastKind === 'digit') break;
      if (lastKind === 'unit' && current > 0 && current < 20 && current % 1 === 0) {
        // "nine fifty" = 950, "twelve fifty" = 1,250: hundreds left unsaid.
        const unitPart = current % 100;
        current = current - unitPart + unitPart * 100 + TENS[w];
      } else current += TENS[w];
      seen = true;
      lastKind = 'ten';
      used = k - start + 1;
      continue;
    }
    if (w === 'a' || w === 'an') {
      // "a thousand", "a hundred"
      const next = words[k + 1];
      if (!seen && next && (next === 'hundred' || next === 'thousand' || next === 'million')) {
        current = 1;
        seen = true;
        lastKind = 'unit';
        continue;
      }
      // "one and a half"
      if (seen && words[k - 1] === 'and' && next === 'half') continue;
      break;
    }
    if (w === 'hundred') {
      if (!seen) break;
      current = (current || 1) * 100;
      lastKind = 'hundred';
      used = k - start + 1;
      continue;
    }
    if (w === 'thousand' || w === 'million' || w === 'grand' || w === 'k_suffix' || w === 'm_suffix' || ((w === 'k' || w === 'm') && seen)) {
      if (!seen) break;
      const scale = w.startsWith('m') || w === 'million' ? 1_000_000 : 1000;
      total += (current || 1) * scale;
      current = 0;
      lastKind = 'scale';
      lastScale = scale;
      used = k - start + 1;
      continue;
    }
    if (w === 'and') {
      // "one hundred and fifty", "two thousand and five", "one and half"
      const next = words[k + 1];
      const after = words[k + 2];
      const nextIsNumber = next !== undefined && (next in UNITS || next in TENS || isDigits(next));
      const nextIsHalf = next === 'half' || (next === 'a' && after === 'half');
      if (seen && (lastKind === 'hundred' || lastKind === 'scale') && nextIsNumber) continue;
      if (seen && nextIsHalf && (lastKind === 'unit' || lastKind === 'digit')) continue;
      break;
    }
    if (w in FRACTIONS && seen && (words[k - 1] === 'and' || words[k - 1] === 'a')) {
      current += FRACTIONS[w];
      used = k - start + 1;
      lastKind = 'digit';
      continue;
    }
    break;
  }
  if (!seen || used === 0) return null;
  const value = Math.round((total + current) * 1000) / 1000;
  // "two thousand five" is usually 2,500 in Nigerian speech.
  const slice = words.slice(start, start + used);
  const last = slice[slice.length - 1];
  const beforeLast = slice[slice.length - 2];
  if ((beforeLast === 'thousand' || beforeLast === 'k_suffix') && last in UNITS && UNITS[last] < 10) {
    const alt = value - UNITS[last] + UNITS[last] * 100;
    return { value: alt, used, alts: [value] };
  }
  return { value, used };
}

/** The transcript as tokens, with each spoken number joined into one token. */
export function tokenize(text: string): Tok[] {
  const raw = rawWords(text);
  const words = raw.map((r) => r.w);
  const pauses = raw.map((r) => r.pause);
  const out: Tok[] = [];
  let moneyBefore = false;
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    const pause = raw[k].pause || (out.length > 0 && w === 'then');
    if (w === 'naira_before') {
      moneyBefore = true;
      continue;
    }
    // "one-five": 1,500 or 15,000
    const dash = w.match(/^([a-z]+)_dash_([a-z]+)$/);
    if (dash) {
      const a = UNITS[dash[1]];
      const b = UNITS[dash[2]];
      const values = [(a * 10 + b) * 100, (a * 10 + b) * 1000];
      out.push({ i: out.length, w: `${dash[1]} ${dash[2]}`, num: values[0], alts: [values[1]], money: moneyBefore, said: `${dash[1]}-${dash[2]}`, pause });
      moneyBefore = false;
      continue;
    }
    const read = readNumber(words, k, pauses);
    if (read) {
      let used = read.used;
      let money = moneyBefore;
      let percent = false;
      let ordinal = false;
      const said = words.slice(k, k + used).filter((x) => !x.endsWith('_suffix')).join(' ');
      const after = words[k + used];
      if (words.slice(k, k + used).some((x) => x === 'k_suffix' || x === 'm_suffix' || x === 'k' || x === 'grand')) money = true;
      if (after && MONEY_AFTER.has(after)) {
        money = true;
        used += 1;
      } else if (after === 'percent_suffix' || after === 'percent') {
        percent = true;
        used += 1;
      } else if (after === 'ordinal_suffix') {
        ordinal = true;
        used += 1;
      }
      out.push({
        i: out.length,
        w: said,
        num: read.value,
        alts: read.alts,
        money: money || undefined,
        percent: percent || undefined,
        ordinal: ordinal || undefined,
        said: said + (money && after && MONEY_AFTER.has(after) ? ` ${after}` : ''),
        pause,
      });
      moneyBefore = false;
      k += used - 1;
      continue;
    }
    moneyBefore = false;
    if (w.endsWith('_suffix')) continue;
    if (w in FRACTIONS) {
      out.push({ i: out.length, w, num: FRACTIONS[w], frac: true, said: w, pause });
      continue;
    }
    // Ordinal words used in dates and choices ("the second one", "on the fifth")
    if (w in ORDINALS) {
      out.push({ i: out.length, w, num: ORDINALS[w], ordinal: true, said: w, pause });
      continue;
    }
    out.push({ i: out.length, w, pause });
  }
  return out;
}

export const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
};

/** Reads a short answer that is only an amount ("two thousand", "5k", "N1,500"), or null. */
export function readAmount(text: string): number | null {
  const toks = tokenize(text).filter((t) => !FILLER_ANSWER.has(t.w));
  const nums = toks.filter((t) => t.num !== undefined && !t.ordinal && !t.frac);
  if (nums.length !== 1) return null;
  return nums[0].num!;
}

const FILLER_ANSWER = new Set(['naira', 'ehn', 'abeg', 'sha', 'o', 'oh', 'na', 'it', 'is', 'was', 'he', 'she', 'paid', 'pay', 'about', 'only', 'just', 'like', 'um', 'uh']);

/** Plain words for comparing names: lowercase letters and digits. */
export const normalizeText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/'s\b/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const money = (n: number) => `₦${(Math.round(n * 100) / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const titleCase = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
