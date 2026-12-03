"use client";

import { useState, useSyncExternalStore } from "react";
import Icon from "@/components/ra/Icon";
import { applyUpdate, usePwa } from "@/lib/client/pwa";

/** Shown when a new version has downloaded. Nothing reloads until the person chooses. */
export default function UpdateToast() {
  const { updateReady } = usePwa();
  // "Later" lasts for this visit, across screens.
  const dismissed = useSyncExternalStore(
    () => () => {},
    () => sessionStorage.getItem("recordam.update-later") === "1",
    () => false,
  );
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!updateReady || hidden || dismissed) return null;
  return (
    <div
      role="status"
      className="fixed z-40 left-4 right-4 top-[max(12px,env(safe-area-inset-top))] lg:left-auto lg:right-6 lg:top-6 lg:w-[380px] rounded-[18px] bg-ra-hero text-white p-4 flex items-center gap-3 shadow-[0_8px_24px_rgba(0,18,25,0.18)]"
    >
      <Icon name="refresh-cw" size={20} className="text-[#EE9B00]" />
      <p className="flex-1 text-[14.5px] leading-[19px]">A new version of Record Am is ready.</p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await applyUpdate();
        }}
        className="min-h-[38px] px-[14px] rounded-[11px] bg-white text-[#001219] text-[14px] font-semibold disabled:opacity-60"
      >
        {busy ? "Updating…" : "Update"}
      </button>
      <button type="button" aria-label="Later" onClick={() => {
          sessionStorage.setItem("recordam.update-later", "1");
          setHidden(true);
        }} className="w-8 h-8 inline-flex items-center justify-center rounded-[9px] text-white/60 hover:text-white">
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}
