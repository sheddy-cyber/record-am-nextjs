"use client";

import { useId } from "react";
import { inputClass } from "@/components/ra/ui";
import { CURRENCY_SYMBOL } from "@/lib/shared/constants";
import type { Customer } from "@/lib/shared/types";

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
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        required={required}
        autoFocus={autoFocus}
        placeholder={placeholder ?? "0"}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ""))}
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
