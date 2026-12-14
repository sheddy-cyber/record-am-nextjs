"use client";

import { BackHeader } from "@/components/app/Page";
import { SectionNote } from "@/components/app/summary";
import Icon from "@/components/ra/Icon";
import { setThemePref, useThemePref, type ThemePref } from "@/lib/client/theme";

const OPTIONS: { value: ThemePref; title: string; detail: string }[] = [
  { value: "system", title: "System", detail: "Matches your device's light or dark setting" },
  { value: "light", title: "Light", detail: "White pages, always" },
  { value: "dark", title: "Dark", detail: "Deep dark: true black, easy on the eyes and the battery" },
];

/** The phone's Appearance screen: light, dark or follow the device. */
export default function AppearancePage() {
  const choice = useThemePref();
  return (
    <div className="max-w-[560px]">
      <BackHeader href="/app/more" title="Appearance" />
      <div role="radiogroup" aria-label="Appearance" className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
        {OPTIONS.map((o) => {
          const selected = o.value === choice;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setThemePref(o.value)}
              className="w-full flex items-center gap-3 px-4 py-[13px] min-h-[58px] text-left border-b border-ra-line-soft last:border-0 hover:bg-ra-wash"
            >
              <span className="flex-1">
                <span className="block text-[15px] tracking-[-0.15px]">{o.title}</span>
                <span className="block mt-0.5 text-[12.5px] leading-[17px] text-ra-stone">{o.detail}</span>
              </span>
              {selected && <Icon name="check" size={19} className="text-ra-brand-text" />}
            </button>
          );
        })}
      </div>
      <SectionNote>Applies straight away, everywhere in the app.</SectionNote>
    </div>
  );
}
