"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/ra/Icon";
import { naira } from "@/lib/format";
import { fetchBranchToday } from "@/lib/data/team";
import { useLoader } from "@/lib/data/useLoader";
import { useBusiness } from "./Business";
import Sheet from "./Sheet";
import { showToast } from "./Toast";

/** Only an owner with more than one open branch moves between them (the phone's rule). */
export function useCanSwitchBranch() {
  const b = useBusiness();
  return b.role === "owner" && b.branches.length > 1;
}

/** The small pill showing the active branch; opens the switcher when it can switch. */
export function BranchPill({ className = "" }: { className?: string }) {
  const b = useBusiness();
  const canSwitch = useCanSwitchBranch();
  const [open, setOpen] = useState(false);
  if (!b.branch.name) return null;
  const inner = (
    <>
      <Icon name="map-pin" size={13} className="text-ra-graphite" />
      <span className="truncate">{b.branch.name}</span>
      {canSwitch ? <Icon name="chevron-down" size={13} className="text-ra-graphite" /> : null}
    </>
  );
  const cls = `inline-flex items-center gap-1.5 max-w-full h-8 px-3 rounded-full bg-ra-paper-deep text-[13px] font-medium ${className}`;
  return (
    <>
      {canSwitch ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Branch: ${b.branch.name}. Switch branch`} className={`${cls} hover:opacity-80`}>
          {inner}
        </button>
      ) : (
        <span className={cls} aria-label={`Branch: ${b.branch.name}`}>
          {inner}
        </span>
      )}
      {open && <BranchSwitcherSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** Branches with today's takings; choosing one switches to it. */
export function BranchSwitcherSheet({ onClose }: { onClose: () => void }) {
  const b = useBusiness();
  const ids = b.branches.map((x) => x.id);
  const today = useLoader(`branch-today:${b.business.id}:${ids.join(",")}`, () => fetchBranchToday(b.business.id, ids));
  const stats = today.data;
  const total = stats ? Object.values(stats).reduce((s, v) => s + v.revenue, 0) : null;
  const ordered = [...b.branches].sort((x, y) => Number(Boolean(y.is_main)) - Number(Boolean(x.is_main)) || x.name.localeCompare(y.name));

  const choose = (id: string, name: string) => {
    if (id !== b.branch.id) {
      b.switchBranch(id);
      showToast(name, "You are now viewing this branch.", "info");
    }
    onClose();
  };

  return (
    <Sheet title="Branches" onClose={onClose}>
      <p className="text-[14px] text-ra-graphite -mt-3 mb-4 ra-num">{total !== null ? `${naira(Math.round(total))} taken across all branches today` : "Choose the branch to work in"}</p>
      <ul className="rounded-[18px] border border-ra-line overflow-hidden">
        {ordered.map((br) => {
          const active = br.id === b.branch.id;
          const s = stats?.[br.id];
          return (
            <li key={br.id} className="border-b border-ra-line-soft last:border-0">
              <button type="button" onClick={() => choose(br.id, br.name)} className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-ra-wash">
                <span className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center shrink-0 ${active ? "bg-ra-ink text-ra-on-ink" : "bg-ra-paper-deep text-ra-graphite"}`}>
                  <Icon name="store" size={17} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="text-[15px] font-medium truncate">{br.name}</span>
                    {br.is_main ? <span className="text-[11px] font-semibold text-ra-brand-text uppercase tracking-[0.4px]">Main</span> : null}
                  </span>
                  <span className="block text-[12.5px] text-ra-stone truncate ra-num">
                    {s ? `${naira(Math.round(s.revenue))} today · ${s.count} ${s.count === 1 ? "sale" : "sales"}` : br.address || "Loading today’s figures…"}
                  </span>
                </span>
                {active ? <Icon name="check" size={19} className="text-ra-brand" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {b.role === "owner" && (
        <Link href="/app/branches" onClick={onClose} className="mt-3 flex items-center gap-3 px-3.5 py-3 rounded-[14px] hover:bg-ra-wash">
          <Icon name="sliders" size={17} className="text-ra-graphite" />
          <span className="flex-1 text-[15px] font-medium">Manage branches and transfers</span>
          <Icon name="chevron-right" size={16} className="text-ra-pebble" />
        </Link>
      )}
    </Sheet>
  );
}
