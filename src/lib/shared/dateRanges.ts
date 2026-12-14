// Copied from the Record Am phone app (lib/dateRanges.ts) so both apps filter
// by the same days. Keep the two in step when either changes.

/**
 * Date ranges for filtering a customer's sales or a supplier's purchases.
 * Dates are local calendar days as 'yyyy-MM-dd'; `from` and `to` are both
 * included. Kept free of app imports so it can be unit tested with plain Node.
 */

export type DateRangePreset =
  | 'all'
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'this_year'
  | 'custom';

export interface DateRangeValue {
  preset: DateRangePreset;
  /** Only for 'custom'. */
  from?: string;
  /** Only for 'custom'. */
  to?: string;
}

export interface ResolvedDateRange {
  /** Undefined for "All time". */
  from?: string;
  to?: string;
  /** Short label for the active filter, e.g. "This month" or "3 Nov – 20 Nov". */
  label: string;
}

export type PresetKey = Exclude<DateRangePreset, 'custom'>;

export const PRESET_LABELS: Record<PresetKey, string> = {
  all: 'All time',
  today: 'Today',
  this_week: 'This week',
  this_month: 'This month',
  last_month: 'Last month',
  last_3_months: 'Last 3 months',
  this_year: 'This year',
};

/** The pills shown by default (customer, supplier and purchase history). */
export const DEFAULT_PRESETS: PresetKey[] = ['all', 'this_month', 'last_month', 'last_3_months', 'this_year'];

export const DATE_RANGE_PRESETS = DEFAULT_PRESETS.map((preset) => ({ preset, label: PRESET_LABELS[preset] }));

/** Monday of the week containing `d` (weeks start on Monday, as on the Sales screen). */
const startOfWeek = (d: Date) => {
  const day = (d.getDay() + 6) % 7; // Monday = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
};

const pad = (n: number) => String(n).padStart(2, '0');

/** A local Date as 'yyyy-MM-dd'. */
export const toDayString = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'yyyy-MM-dd' as a local Date at midnight (not UTC, which would shift the day). */
export const fromDayString = (day: string): Date => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "3 Nov", or "3 Nov 2025" when the year isn't `currentYear`. */
export const shortDay = (day: string, currentYear: number): string => {
  const d = fromDayString(day);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === currentYear ? base : `${base} ${d.getFullYear()}`;
};

/** Orders a custom range, and keeps it from running past today. */
export function normaliseCustomRange(from: string, to: string, today: Date = new Date()): { from: string; to: string } {
  const todayStr = toDayString(today);
  let a = from <= to ? from : to;
  let b = from <= to ? to : from;
  if (b > todayStr) b = todayStr;
  if (a > b) a = b;
  return { from: a, to: b };
}

export function resolveDateRange(value: DateRangeValue, today: Date = new Date()): ResolvedDateRange {
  const y = today.getFullYear();
  const m = today.getMonth();
  const todayStr = toDayString(today);
  switch (value.preset) {
    case 'today':
      return { from: todayStr, to: todayStr, label: 'Today' };
    case 'this_week':
      return { from: toDayString(startOfWeek(today)), to: todayStr, label: 'This week' };
    case 'this_month':
      return { from: toDayString(new Date(y, m, 1)), to: todayStr, label: 'This month' };
    case 'last_month':
      return { from: toDayString(new Date(y, m - 1, 1)), to: toDayString(new Date(y, m, 0)), label: 'Last month' };
    case 'last_3_months':
      // The two months before this one, plus this month so far.
      return { from: toDayString(new Date(y, m - 2, 1)), to: todayStr, label: 'Last 3 months' };
    case 'this_year':
      return { from: toDayString(new Date(y, 0, 1)), to: todayStr, label: 'This year' };
    case 'custom': {
      if (!value.from || !value.to) return { label: 'All time' };
      const { from, to } = normaliseCustomRange(value.from, value.to, today);
      const label = from === to ? shortDay(from, y) : `${shortDay(from, y)} – ${shortDay(to, y)}`;
      return { from, to, label };
    }
    default:
      return { label: 'All time' };
  }
}

/** The range as words that follow a noun: "No sales this month", "…from 3 Nov to 20 Nov". */
export function periodPhrase(value: DateRangeValue, today: Date = new Date()): string {
  switch (value.preset) {
    case 'today':
      return 'today';
    case 'this_week':
      return 'this week';
    case 'this_month':
      return 'this month';
    case 'last_month':
      return 'last month';
    case 'last_3_months':
      return 'in the last 3 months';
    case 'this_year':
      return 'this year';
    case 'custom': {
      const r = resolveDateRange(value, today);
      if (!r.from || !r.to) return 'yet';
      const y = today.getFullYear();
      return r.from === r.to ? `on ${shortDay(r.from, y)}` : `from ${shortDay(r.from, y)} to ${shortDay(r.to, y)}`;
    }
    default:
      return 'yet';
  }
}

/** Start and end of the range as ISO instants, for filtering `created_at`. */
export function rangeToIso(from: string, to: string): { startIso: string; endIso: string } {
  const start = fromDayString(from);
  const end = fromDayString(to);
  end.setHours(23, 59, 59, 999);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

/** Is an ISO timestamp (or a 'yyyy-MM-dd' day) inside the range? */
export function isInRange(value: string, from?: string, to?: string): boolean {
  if (!from || !to) return true;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : toDayString(new Date(value));
  return day >= from && day <= to;
}
