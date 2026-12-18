"use client";

import { useId, useLayoutEffect, useRef, type InputHTMLAttributes } from "react";
import { inputClass } from "@/components/ra/ui";
import { CURRENCY_SYMBOL } from "@/lib/shared/constants";
import type { Customer } from "@/lib/shared/types";

/** "12345.5" → "12,345.5": the naira part grouped in threes, the rest as typed. */
export function groupAmount(raw: string): string {
  if (!raw) return "";
  const dot = raw.indexOf(".");
  const whole = dot < 0 ? raw : raw.slice(0, dot);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dot < 0 ? grouped : `${grouped}${raw.slice(dot)}`;
}

/** What was typed, without the commas: digits and at most one decimal point. */
export function cleanAmount(text: string): string {
  const s = text.replace(/[^0-9.]/g, "");
  const dot = s.indexOf(".");
  return dot < 0 ? s : s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "");
}

/** How many digits and points come before a place in the text: where the caret is, ignoring commas. */
const marksBefore = (text: string, at: number) => text.slice(0, at).replace(/[^0-9.]/g, "").length;

/**
 * An amount box that shows thousands separators as you type ("25,000") and
 * reports the plain number text ("25000"), so whatever reads it needs no change.
 * The caret stays where it was, and backspace over a comma deletes the digit before it.
 */
export function AmountInput({
  value,
  onChange,
  placeholder,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onChange: (raw: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const shown = groupAmount(value);
  useLayoutEffect(() => {
    const el = ref.current;
    const want = caret.current;
    caret.current = null;
    if (!el || want === null || document.activeElement !== el) return;
    let pos = 0;
    for (let seen = 0; pos < shown.length && seen < want; pos++) if (/[0-9.]/.test(shown[pos])) seen++;
    el.setSelectionRange(pos, pos);
  });
  return (
    <input
      ref={ref}
      inputMode="decimal"
      autoComplete="off"
      {...rest}
      placeholder={placeholder && /^\d+(\.\d+)?$/.test(placeholder) ? groupAmount(placeholder) : placeholder}
      value={shown}
      onChange={(e) => {
        const el = e.target;
        const at = el.selectionStart ?? el.value.length;
        let raw = cleanAmount(el.value);
        let before = marksBefore(el.value, at);
        if (raw === value && el.value.length < shown.length && before > 0) {
          // Only a comma went (backspace just after it): take the digit before it instead.
          raw = value.slice(0, before - 1) + value.slice(before);
          before -= 1;
        }
        caret.current = before;
        onChange(raw);
      }}
    />
  );
}

/** Amount field with the naira sign, numeric keyboard on phones. */
export function MoneyInput({
  id,
  value,
  onChange,
  placeholder,
  required,
  autoFocus,
  className = "",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  className?: string;
}) {
  return (
    <div className="relative">
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-ra-stone text-[16px] pointer-events-none">{CURRENCY_SYMBOL}</span>
      <AmountInput
        id={id}
        value={cleanAmount(value)}
        required={required}
        autoFocus={autoFocus}
        placeholder={placeholder ?? "0"}
        onChange={onChange}
        className={`${inputClass} pl-9 ra-num ${className}`}
      />
    </div>
  );
}

/** The app's segmented choice. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 p-1 rounded-[14px] bg-ra-paper-deep">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-w-fit px-3 h-10 rounded-[11px] text-[14px] font-medium transition-colors ${
            value === o.value ? "bg-ra-card text-ra-ink shadow-[0_1px_2px_rgba(0,18,25,0.08)]" : "text-ra-graphite hover:text-ra-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Customer name (suggests saved customers, as the phone does) and phone. */
export function CustomerFields({
  customers,
  name,
  phone,
  onName,
  onPhone,
  required,
}: {
  customers: Customer[];
  name: string;
  phone: string;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
  required?: boolean;
}) {
  const listId = useId();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label htmlFor={`${listId}-name`} className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
          Customer name{required ? <span className="text-ra-brand-text"> *</span> : " (optional)"}
        </label>
        <input
          id={`${listId}-name`}
          list={listId}
          value={name}
          required={required}
          autoComplete="off"
          onChange={(e) => {
            onName(e.target.value);
            const match = customers.find((c) => c.name.toLowerCase() === e.target.value.trim().toLowerCase());
            if (match?.phone && !phone) onPhone(match.phone);
          }}
          className={inputClass}
          placeholder="Walk-in customer"
        />
        <datalist id={listId}>
          {customers.slice(0, 300).map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
      </div>
      <div>
        <label htmlFor={`${listId}-phone`} className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
          Phone (optional)
        </label>
        <input id={`${listId}-phone`} type="tel" value={phone} onChange={(e) => onPhone(e.target.value)} className={inputClass} placeholder="0803 000 0000" />
      </div>
    </div>
  );
}
