// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - spoken numbers
//
// The model copies the words each number came from. These helpers turn those
// words into every value they could reasonably mean, so the app can refuse a
// number that was never said. No imports: unit-tested from Node.
// ============================================================

const UNITS: Record<string, number> = {
  zero: 0, oh: 0, nil: 0,
  a: 1, an: 1, one: 1, single: 1,
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  // Common mishearings / Pidgin spellings
  tree: 3, fiftin: 15, wan: 1, tu: 2,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = {
  hundred: 100, thousand: 1000, k: 1000, grand: 1000, million: 1_000_000, m: 1_000_000, mill: 1_000_000,
};
const FRACTIONS: Record<string, number> = { half: 0.5, quarter: 0.25 };

/** Lowercase, split digits from letters ("85k" → "85 k"), drop currency words and punctuation. */
export function tokenizeNumberWords(words: string): string[] {
  return words
    .toLowerCase()
    // Everyday quantity words: "a pair of", "a couple", "half a dozen".
    .replace(/\b(?:a\s+)?(?:pair|couple)(?:\s+of)?\b/g, ' 2 ')
    .replace(/\bhalf\s+a\s+dozen\b/g, ' half dozen ')
    .replace(/₦/g, ' ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\bn(?=\d)/g, ' ')
    .replace(/(\d)(k|m)\b/g, '$1 $2')
    .replace(/(\d)([a-z]{2,})/g, '$1 $2')
    .replace(/(\d)\s*(thousand|hundred|million)/g, '$1 $2')
    .replace(/-/g, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/[^a-z0-9. ]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t && t !== 'naira' && t !== 'ngn' && t !== 'and');
}

const isNumberToken = (t: string) =>
  /^\d+(\.\d+)?$/.test(t) || t in UNITS || t in TENS || t in SCALES || t in FRACTIONS || t === 'dozen';

function tokenValue(t: string): number | null {
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  if (t in UNITS) return UNITS[t];
  if (t in TENS) return TENS[t];
  return null;
}

/**
 * Reads one run of number tokens the usual way ("two thousand five hundred" →
 * 2500, "85 k" → 85000, "one and half" → 1.5, "dozen" → 12).
 */
function readRun(tokens: string[]): number | null {
  let total = 0;
  let current = 0;
  let seen = false;
  let lastSmall = false; // last token was 0-19 or a digit string with nothing after it
  for (const t of tokens) {
    const v = tokenValue(t);
    if (v !== null) {
      // "one five" or "2 5" is a run of digits, not one plus five: leave it to the shorthand reading.
      if (lastSmall || (seen && current % 100 !== 0 && v >= 10) || (/^\d/.test(t) && seen && current !== 0)) return null;
      current += v;
      seen = true;
      lastSmall = v < 20 || /^\d/.test(t);
      continue;
    }
    lastSmall = false;
    if (t in SCALES) {
      const scale = SCALES[t];
      if (!seen && current === 0) current = 1;
      if (scale === 100) current *= 100;
      else {
        total += current * scale;
        current = 0;
      }
      seen = true;
    } else if (t in FRACTIONS) {
      current += FRACTIONS[t];
      seen = true;
    } else if (t === 'dozen') {
      current = (current || 1) * 12;
      seen = true;
    }
  }
  return seen ? total + current : null;
}

/** Splits the words into runs of number tokens ("2 bags at 85 k" → [["2"], ["85","k"]]). */
function numberRuns(tokens: string[]): string[][] {
  const runs: string[][] = [];
  let run: string[] = [];
  for (const t of tokens) {
    if (isNumberToken(t)) run.push(t);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

/**
 * Every value the words could mean. Ambiguous Nigerian shorthand is expanded:
 * "one-five" → 1.5, 15, 150, 1500, 15000; "two thousand five" → 2005 or 2500;
 * "dozen" → 1 (one dozen) or 12 (pieces).
 */
/**
 * Each number phrase in the text with every value it could mean: "half dozen
 * eggs, 5k" → [{6, 0.5}, {5000}]. One phrase is one number, however it reads.
 */
export function phraseValues(text: string | null | undefined): Set<number>[] {
  if (!text) return [];
  return numberRuns(tokenizeNumberWords(text))
    // Separate digit groups ("300 5") are separate numbers, not one phrase.
    .flatMap((run) => (run.length > 1 && run.every((t) => /^\d/.test(t)) ? run.map((t) => [t]) : [run]))
    .map((run) => candidateValues(run.join(' ')))
    .filter((set) => set.size > 0);
}

export function candidateValues(words: string | null | undefined): Set<number> {
  const out = new Set<number>();
  if (!words) return out;
  const tokens = tokenizeNumberWords(words);
  for (const run of numberRuns(tokens)) {
    const value = readRun(run);
    if (value !== null) out.add(round(value));
    // Separate digit groups ("300 5") are separate numbers.
    if (value === null && run.every((t) => /^\d/.test(t))) run.forEach((t) => out.add(round(Number(t))));

    // "one five" / "one-five" / "two five": a whole-number head and a single digit.
    const plain = run.map(tokenValue);
    if (run.length === 2 && plain[0] !== null && plain[1] !== null && plain[0]! < 10 && plain[1]! < 10) {
      const head = plain[0]!;
      const digit = plain[1]!;
      for (const v of [head + digit / 10, head * 10 + digit, (head * 10 + digit) * 10, (head * 10 + digit) * 100, (head * 10 + digit) * 1000]) {
        out.add(round(v));
      }
    }

    // "nine fifty" = 950, "twelve fifty" = 1,250: hundreds left unsaid.
    if (run.length === 2 && plain[0] !== null && plain[1] !== null && plain[0]! < 20 && plain[1]! >= 10 && plain[1]! < 100 && plain[1]! % 10 === 0) {
      out.add(round(plain[0]! * 100 + plain[1]!));
    }

    // "two thousand five" may mean 2,500.
    const last = run[run.length - 1];
    const prev = run[run.length - 2];
    const lastValue = tokenValue(last);
    if (prev && SCALES[prev] === 1000 && lastValue !== null && lastValue < 10 && value !== null) {
      out.add(round(value - lastValue + lastValue * 100));
    }
    if (run.includes('dozen')) out.add(round((readRun(run.filter((t) => t !== 'dozen')) || 1)));
  }
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** True when the words could mean more than one amount ("one-five", "two thousand five"). */
export function isAmbiguous(words: string | null | undefined): boolean {
  return candidateValues(words).size > 1;
}

/**
 * Values the words lead to by simple arithmetic on the numbers in them:
 * "two crates of 24 bottles" → 48, "five people, one each" → 5, "3 cartons
 * and 2 more" → 5. Lets the model reason with what was said, while a number
 * that can't be built from the quoted words is still refused.
 */
export function derivedValues(words: string | null | undefined): Set<number> {
  const out = new Set<number>();
  if (!words) return out;
  const runs = numberRuns(tokenizeNumberWords(words))
    .map((run) => readRun(run))
    .filter((v): v is number => v !== null);
  for (let i = 0; i < runs.length; i++) {
    for (let j = i + 1; j < runs.length; j++) {
      out.add(round(runs[i] * runs[j]));
      out.add(round(runs[i] + runs[j]));
      if (runs[j] !== 0) out.add(round(runs[i] / runs[j]));
    }
  }
  return out;
}

export function wordsMeanValue(words: string | null | undefined, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  const close = (c: number) => Math.abs(c - value) <= Math.max(0.001, Math.abs(value) * 0.005);
  for (const c of candidateValues(words)) if (close(c)) return true;
  for (const c of derivedValues(words)) if (close(c)) return true;
  return false;
}

const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/₦/g, ' ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** True when the quoted words really are in what was said (ignoring case, punctuation and spacing). */
export function quotedFrom(words: string | null | undefined, transcript: string): boolean {
  if (!words) return false;
  const w = squash(words);
  const t = squash(transcript);
  if (!w) return false;
  if (t.includes(w)) return true;
  const compactW = w.replace(/ /g, '');
  if (t.replace(/ /g, '').includes(compactW)) return true;
  // Words may be quoted in a slightly different order or with a filler dropped.
  const tokens = new Set(t.split(' '));
  const needed = w.split(' ').filter((x) => x.length > 0);
  return needed.length > 0 && needed.every((x) => tokens.has(x));
}

/** A number is trusted only when its words were said and those words can mean it. */
export function numberIsSupported(value: number | null | undefined, words: string | null | undefined, transcript: string) {
  if (value === null || value === undefined) return false;
  return quotedFrom(words, transcript) && wordsMeanValue(words, value);
}
