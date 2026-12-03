import { CURRENCY_SYMBOL } from "./shared/constants";

/** ₦12,500 (kobo only when there are any), as the phone shows amounts. */
export function naira(value: number | null | undefined, opts: { kobo?: boolean } = {}): string {
  const n = Number(value ?? 0);
  const hasKobo = Math.round(n * 100) % 100 !== 0;
  const digits = opts.kobo || hasKobo ? 2 : 0;
  const sign = n < 0 ? "-" : "";
  return `${sign}${CURRENCY_SYMBOL}${Math.abs(n).toLocaleString("en-NG", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
}

/** The whole naira and the kobo apart, for the Home hero figure. */
export function nairaParts(value: number | null | undefined) {
  const n = Math.abs(Number(value ?? 0));
  const whole = Math.floor(n);
  const kobo = String(Math.round((n - whole) * 100)).padStart(2, "0");
  return { sign: Number(value ?? 0) < 0 ? "-" : "", whole: `${CURRENCY_SYMBOL}${whole.toLocaleString("en-NG")}`, kobo };
}

/** 3, 2.5 or 0.25: quantities without trailing zeros. */
export const count = (n: number | null | undefined) => Number(Number(n ?? 0).toFixed(2)).toLocaleString("en-NG");

export const timeOf = (iso: string) => new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export const dayOf = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" }).format(d);
};

/** Parses what someone typed as an amount: "12,500" → 12500. */
export function parseAmount(text: string | number | null | undefined): number {
  if (typeof text === "number") return text;
  const n = Number(String(text ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
