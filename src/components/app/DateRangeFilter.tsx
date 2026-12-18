"use client";

import { useState } from "react";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button, inputClass } from "@/components/ra/ui";
import {
  DEFAULT_PRESETS,
  PRESET_LABELS,
  normaliseCustomRange,
  resolveDateRange,
  toDayString,
  type DateRangeValue,
  type PresetKey,
} from "@/lib/shared/dateRanges";
import Sheet from "./Sheet";

/** The phone's filter pill: ink when chosen, card with a hairline when not. */
export function Pill({
  label,
  active,
  onClick,
  icon,
  count,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  icon?: IconName;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13.5px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
        active ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "bg-ra-card border-ra-line text-ra-graphite hover:bg-ra-wash"
      }`}
    >
      {icon ? <Icon name={icon} size={14} className={active ? "" : "text-ra-graphite"} /> : null}
      {label}
      {count !== undefined ? <span className={`text-[12px] ra-num ${active ? "opacity-70" : "text-ra-stone"}`}>{count}</span> : null}
    </button>
  );
}

/** A row of pills that scrolls sideways on narrow screens. */
export function PillRow({ children, className = "", label }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <div role="group" aria-label={label} className={`ra-no-scrollbar flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 xl:flex-wrap xl:overflow-visible ${className}`}>
      {children}
    </div>
  );
}

/**
 * The phone's date range filter: All time, This month, Last month, Last 3
 * months, This year, and Custom (From and To in a sheet).
 */
export function DateRangeFilter({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  className = "",
}: {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  /** Which preset pills to show, in order. Custom is always last. */
  presets?: PresetKey[];
  className?: string;
}) {
  const resolved = resolveDateRange(value);
  const [open, setOpen] = useState(false);

  return (
    <>
      <PillRow label="Dates" className={className}>
        {presets.map((preset) => (
          <Pill key={preset} label={PRESET_LABELS[preset]} active={value.preset === preset} onClick={() => onChange({ preset })} />
        ))}
        <Pill label={value.preset === "custom" && resolved.from ? resolved.label : "Custom"} icon="calendar" active={value.preset === "custom"} onClick={() => setOpen(true)} />
      </PillRow>
      {open && (
        <CustomDatesSheet
          from={resolved.from}
          to={resolved.to}
          onClose={() => setOpen(false)}
          onApply={(from, to) => {
            onChange({ preset: "custom", from, to });
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/**
 * The Custom sheet: From and To, both included, never past today. Opens on
 * the days given, or from the 1st of this month to today.
 */
export function CustomDatesSheet({
  from,
  to,
  onClose,
  onApply,
  action = "Show records",
}: {
  from?: string;
  to?: string;
  onClose: () => void;
  /** The days in order, kept to today at the latest. */
  onApply: (from: string, to: string) => void;
  action?: string;
}) {
  const today = toDayString(new Date());
  const [draft, setDraft] = useState(() => {
    const now = new Date();
    return { from: from ?? toDayString(new Date(now.getFullYear(), now.getMonth(), 1)), to: to ?? today };
  });
  const apply = () => {
    const days = normaliseCustomRange(draft.from, draft.to);
    onApply(days.from, days.to);
  };

  return (
    <Sheet title="Choose dates" onClose={onClose}>
      <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Show records from one day to another</p>
      <div className="grid grid-cols-2 gap-3 mb-5">
        {(["from", "to"] as const).map((field) => (
          <label key={field} className="block min-w-0">
            <span className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">{field === "from" ? "From" : "To"}</span>
            <input
              type="date"
              value={draft[field]}
              max={today}
              onChange={(e) => e.target.value && setDraft((d) => ({ ...d, [field]: e.target.value }))}
              className={`${inputClass} ra-num`}
            />
          </label>
        ))}
      </div>
      <Button full onClick={apply}>
        {action}
      </Button>
    </Sheet>
  );
}
