"use client";

import { useId } from "react";
import { inputClass } from "@/components/ra/ui";
import type { PurchaseChoice } from "@/lib/data/save";
import type { Supplier } from "@/lib/shared/types";

/** "Record this as a purchase" with supplier and paid-in-full, as on the phone's stock screens. */
export default function PurchaseFields({ value, onChange, suppliers }: { value: PurchaseChoice; onChange: (v: PurchaseChoice) => void; suppliers: Supplier[] }) {
  const id = useId();
  return (
    <fieldset className="rounded-[14px] bg-ra-paper-deep p-3.5">
      <label className="flex items-center gap-2.5 text-[14.5px] font-medium cursor-pointer">
        <input type="checkbox" checked={value.record} onChange={(e) => onChange({ ...value, record: e.target.checked })} className="w-4 h-4 accent-[var(--ra-brand)]" />
        Record this as a purchase
      </label>
      {value.record && (
        <div className="mt-3 flex flex-col gap-3">
          <div>
            <label htmlFor={`${id}-sup`} className="block text-[13px] font-medium text-ra-graphite mb-1.5">
              Supplier{value.paidInFull ? " (optional)" : " *"}
            </label>
            <input id={`${id}-sup`} list={`${id}-list`} value={value.supplierName} onChange={(e) => onChange({ ...value, supplierName: e.target.value })} className={inputClass} placeholder="Who you bought from" />
            <datalist id={`${id}-list`}>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </div>
          <label className="flex items-center gap-2.5 text-[14px] cursor-pointer">
            <input type="checkbox" checked={value.paidInFull} onChange={(e) => onChange({ ...value, paidInFull: e.target.checked })} className="w-4 h-4 accent-[var(--ra-brand)]" />
            Paid in full
          </label>
          {!value.paidInFull && <p className="text-[12.5px] text-ra-stone -mt-1">The full cost is recorded as owed to the supplier.</p>}
        </div>
      )}
    </fieldset>
  );
}
