// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: spoken dates
// "yesterday", "last Friday", "by Friday", "next week", "on the 15th",
// "two days ago", "next tomorrow" (Nigerian: the day after tomorrow),
// "end of the month". Resolved from TODAY in the shop's time zone.
// ============================================================

import { MONTHS, MONTH_SHORT, WEEKDAY_SHORT, WEEKDAYS } from './lexicon';
import type { Tok } from './text';

export interface FoundDate {
  start: number;
  end: number; // exclusive
  iso: string;
  /** past: an event date; future: a due date; either: a weekday or day of month that depends on context. */
  sense: 'past' | 'future' | 'either';
  /** For "either": the date if it is meant as a due date. */
  futureIso?: string;
}

const DAY = 86_400_000;
const parse = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const isoOf = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoOf(new Date(parse(iso).getTime() + n * DAY));
export const dayDiff = (a: string, b: string) => Math.round((parse(a).getTime() - parse(b).getTime()) / DAY);

function weekdayIndex(w: string | undefined): number {
  if (!w) return -1;
  const full = WEEKDAY_SHORT[w] ?? w;
  return WEEKDAYS.indexOf(full.replace(/s$/, ''));
}

function monthIndex(w: string | undefined): number {
  if (!w) return -1;
  const i = MONTHS.indexOf(w);
  if (i >= 0) return i;
  return w in MONTH_SHORT ? MONTH_SHORT[w] : -1;
}

function nextWeekday(today: string, target: number, includeToday = false) {
  const d = parse(today).getUTCDay();
  let diff = (target - d + 7) % 7;
  if (diff === 0 && !includeToday) diff = 7;
  return addDays(today, diff);
}

function lastWeekday(today: string, target: number) {
  const d = parse(today).getUTCDay();
  let diff = (d - target + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(today, -diff);
}

function endOfMonth(today: string) {
  const d = parse(today);
  return isoOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)));
}

function dayOfMonth(today: string, day: number, month?: number): { past: string; future: string } | null {
  const t = parse(today);
  const y = t.getUTCFullYear();
  const m = month ?? t.getUTCMonth();
  const make = (yy: number, mm: number) => {
    const d = new Date(Date.UTC(yy, mm, day, 12));
    return d.getUTCDate() === day ? isoOf(d) : null;
  };
  const same = make(y, m);
  if (!same) return null;
  if (month !== undefined) {
    // "15th December": this year's, or next year's if it is far behind for a due date.
    const prevYear = make(y - 1, m)!;
    const nextYear = make(y + 1, m)!;
    return { past: same <= today ? same : prevYear, future: same >= today ? same : nextYear };
  }
  const nextMonth = make(m === 11 ? y + 1 : y, (m + 1) % 12) ?? same;
  const prevMonth = make(m === 0 ? y - 1 : y, (m + 11) % 12) ?? same;
  return { past: same <= today ? same : prevMonth, future: same >= today ? same : nextMonth };
}

const NUMBER_DAYS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, a: 1 };

/** Finds the first date phrase at or after `from`. */
export function findDates(toks: Tok[], today: string): FoundDate[] {
  const out: FoundDate[] = [];
  const w = (k: number) => toks[k]?.w;
  for (let k = 0; k < toks.length; k++) {
    const t = w(k);
    if (!t) continue;
    // day before yesterday / next tomorrow
    if (t === 'day' && w(k + 1) === 'before' && w(k + 2) === 'yesterday') {
      out.push({ start: k, end: k + 3, iso: addDays(today, -2), sense: 'past' });
      k += 2;
      continue;
    }
    if (t === 'yesterday' || t === 'yestaday' || t === 'yesterdays') {
      out.push({ start: k, end: k + 1, iso: addDays(today, -1), sense: 'past' });
      continue;
    }
    if (t === 'next' && w(k + 1) === 'tomorrow') {
      out.push({ start: k, end: k + 2, iso: addDays(today, 2), sense: 'future' });
      k += 1;
      continue;
    }
    if (t === 'tomorrow' || t === 'tomoro' || t === 'tommorow' || t === 'tmrw') {
      out.push({ start: k, end: k + 1, iso: addDays(today, 1), sense: 'future' });
      continue;
    }
    if (t === 'today' || t === 'tonight' || (t === 'this' && (w(k + 1) === 'morning' || w(k + 1) === 'afternoon' || w(k + 1) === 'evening'))) {
      out.push({ start: k, end: t === 'this' ? k + 2 : k + 1, iso: today, sense: 'either', futureIso: today });
      if (t === 'this') k += 1;
      continue;
    }
    // end of the month / month end
    if ((t === 'end' && (w(k + 1) === 'of' || w(k + 1) === 'month')) || (t === 'month' && w(k + 1) === 'end')) {
      let e = k + 1;
      while (e < toks.length && ['of', 'the', 'this', 'month', 'end'].includes(w(e)!)) e++;
      if (toks.slice(k, e).some((x) => x.w === 'month')) {
        out.push({ start: k, end: e, iso: endOfMonth(today), sense: 'future' });
        k = e - 1;
        continue;
      }
      if (w(k + 1) === 'of' && (w(k + 2) === 'week' || (w(k + 2) === 'the' && w(k + 3) === 'week'))) {
        const e2 = w(k + 2) === 'week' ? k + 3 : k + 4;
        out.push({ start: k, end: e2, iso: nextWeekday(today, 6, true), sense: 'future' });
        k = e2 - 1;
        continue;
      }
    }
    // next week / next month / last week
    if ((t === 'next' || t === 'last' || t === 'this' || t === 'coming') && (w(k + 1) === 'week' || w(k + 1) === 'month')) {
      const unit = w(k + 1)!;
      const sign = t === 'last' ? -1 : 1;
      const days = unit === 'week' ? 7 : 30;
      if (t === 'this' && unit === 'week') out.push({ start: k, end: k + 2, iso: nextWeekday(today, 5, true), sense: 'future' });
      else if (t === 'this' && unit === 'month') out.push({ start: k, end: k + 2, iso: endOfMonth(today), sense: 'future' });
      else out.push({ start: k, end: k + 2, iso: addDays(today, sign * days), sense: sign < 0 ? 'past' : 'future' });
      k += 1;
      continue;
    }
    // weekdays: "last Friday", "next Friday", "this Friday", "Friday", "on Friday"
    const qualifier = ['last', 'next', 'this', 'coming', 'following', 'previous'].includes(t) ? t : null;
    const wd = weekdayIndex(qualifier ? w(k + 1) : t);
    if (wd >= 0) {
      const start = k;
      const end = qualifier ? k + 2 : k + 1;
      if (qualifier === 'last' || qualifier === 'previous') out.push({ start, end, iso: lastWeekday(today, wd), sense: 'past' });
      else if (qualifier === 'coming') out.push({ start, end, iso: nextWeekday(today, wd), sense: 'future' });
      else if (qualifier === 'next' || qualifier === 'following') {
        // "next Friday": the Friday of next week when this week's Friday is still ahead.
        const coming = nextWeekday(today, wd);
        const todayIdx = (parse(today).getUTCDay() + 6) % 7; // Monday = 0
        const comingIdx = (wd + 6) % 7;
        out.push({ start, end, iso: comingIdx > todayIdx ? addDays(coming, 7) : coming, sense: 'future' });
      }
      else out.push({ start, end, iso: lastWeekday(today, wd), sense: 'either', futureIso: nextWeekday(today, wd, qualifier === 'this') });
      k = end - 1;
      continue;
    }
    // "2 days ago", "three days ago", "in 3 days", "in two weeks"
    const n = toks[k].num ?? (t in NUMBER_DAYS ? NUMBER_DAYS[t] : undefined);
    if (n !== undefined && !toks[k].money && (w(k + 1) === 'days' || w(k + 1) === 'day' || w(k + 1) === 'weeks' || w(k + 1) === 'week')) {
      const days = n * (w(k + 1)!.startsWith('week') ? 7 : 1);
      if (w(k + 2) === 'ago' || w(k + 2) === 'back') {
        out.push({ start: k, end: k + 3, iso: addDays(today, -days), sense: 'past' });
        k += 2;
        continue;
      }
      if (w(k - 1) === 'in' || w(k - 1) === 'within' || w(k - 1) === 'after') {
        out.push({ start: k - 1, end: k + 2, iso: addDays(today, days), sense: 'future' });
        k += 1;
        continue;
      }
    }
    // "15th", "the 15th of December", "December 15", "15 December"
    const mBefore = monthIndex(t);
    if (mBefore >= 0 && toks[k + 1]?.num !== undefined && !toks[k + 1].money && toks[k + 1].num! >= 1 && toks[k + 1].num! <= 31) {
      const d = dayOfMonth(today, toks[k + 1].num!, mBefore);
      if (d) {
        out.push({ start: k, end: k + 2, iso: d.past, futureIso: d.future, sense: 'either' });
        k += 1;
        continue;
      }
    }
    if (toks[k].num !== undefined && !toks[k].money && (toks[k].ordinal || monthIndex(w(k + 1)) >= 0 || (w(k + 1) === 'of' && monthIndex(w(k + 2)) >= 0))) {
      const day = toks[k].num!;
      if (day >= 1 && day <= 31 && Number.isInteger(day)) {
        let end = k + 1;
        let month: number | undefined;
        if (monthIndex(w(end)) >= 0) month = monthIndex(w(end++));
        else if (w(end) === 'of' && monthIndex(w(end + 1)) >= 0) {
          month = monthIndex(w(end + 1));
          end += 2;
        }
        // An ordinal alone counts as a date only after "on", "by", "the", "before"…
        const lead = w(k - 1);
        if (month !== undefined || ['on', 'by', 'the', 'before', 'till', 'until', 'latest', 'due'].includes(lead ?? '')) {
          const d = dayOfMonth(today, day, month);
          if (d) {
            const start = lead === 'the' ? k - 1 : k;
            out.push({ start, end, iso: d.past, futureIso: d.future, sense: 'either' });
            k = end - 1;
            continue;
          }
        }
      }
    }
  }
  return out;
}
