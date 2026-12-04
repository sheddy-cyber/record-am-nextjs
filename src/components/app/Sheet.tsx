"use client";

import { useEffect } from "react";
import Icon from "@/components/ra/Icon";

/** Bottom sheet on phones, centred dialog on computers, as the app's sheets. */
export default function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ra-scrim" onClick={onClose} />
      <div className={`relative w-full ${wide ? "sm:max-w-[720px]" : "sm:max-w-[480px]"} max-h-[92dvh] overflow-y-auto bg-ra-card rounded-t-[28px] sm:rounded-[28px] p-5 sm:p-6 pb-[max(20px,env(safe-area-inset-bottom))] shadow-[0_8px_24px_rgba(0,18,25,0.1)]`}>
        <div className="sm:hidden mx-auto -mt-1 mb-4 w-10 h-1 rounded-full bg-ra-line-strong" />
        <div className="flex items-start justify-between gap-4 mb-5">
          <h2 className="text-[20px] font-semibold tracking-[-0.3px]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 -mr-2 -mt-1 inline-flex items-center justify-center rounded-[10px] text-ra-stone hover:text-ra-ink">
            <Icon name="x" size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
