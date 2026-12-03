"use client";

import { setThemePref, useThemePref, type ThemePref } from "@/lib/client/theme";

const OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Segmented control, as on the app's Appearance screen. */
export default function ThemeSwitch({ large }: { large?: boolean }) {
  const pref = useThemePref();
  return (
    <div role="radiogroup" aria-label="Appearance" className={`flex p-[3px] rounded-[11px] bg-ra-paper ${large ? "" : "border border-ra-line"}`}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={pref === o.value}
          onClick={() => setThemePref(o.value)}
          className={`flex-1 ${large ? "h-10 text-[14.5px]" : "h-8 text-[13px]"} rounded-[9px] font-medium transition-colors ${
            pref === o.value ? "bg-ra-ink text-ra-on-ink" : "text-ra-graphite hover:text-ra-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
