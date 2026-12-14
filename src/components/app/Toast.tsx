"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/ra/Icon";

// The phone's short confirmations ("Marked as bought", "Expense recorded"):
// one line, maybe a second, gone after a few seconds.
const EVENT = "ra:toast";
type Tone = "success" | "danger" | "info";
type ToastMsg = { id: number; title: string; body?: string; tone: Tone };

export function showToast(title: string, body?: string, tone: Tone = "success") {
  window.dispatchEvent(new CustomEvent<ToastMsg>(EVENT, { detail: { id: Date.now() + Math.random(), title, body, tone } }));
}

export function useToast() {
  return { show: showToast };
}

/** Mounted once by the app shell. */
export function Toaster() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const m = (e as CustomEvent<ToastMsg>).detail;
      setMsg(m);
      clearTimeout(timer);
      timer = setTimeout(() => setMsg((cur) => (cur?.id === m.id ? null : cur)), m.tone === "danger" ? 6000 : 3500);
    };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      clearTimeout(timer);
    };
  }, []);
  if (!msg) return null;
  return (
    <div
      role={msg.tone === "danger" ? "alert" : "status"}
      className="fixed z-[60] left-1/2 -translate-x-1/2 top-[max(12px,env(safe-area-inset-top))] w-[calc(100%-32px)] max-w-[420px] rounded-[16px] bg-ra-card border border-ra-line px-4 py-3 shadow-[0_8px_24px_rgba(0,18,25,0.14)] flex items-start gap-2.5"
    >
      <span
        className={`mt-px w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 ${
          msg.tone === "danger" ? "bg-ra-red-tint text-ra-red-text" : msg.tone === "info" ? "bg-ra-blue-tint text-ra-blue-text" : "bg-ra-green-tint text-ra-green-text"
        }`}
      >
        <Icon name={msg.tone === "danger" ? "alert-triangle" : msg.tone === "info" ? "info" : "check"} size={14} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14.5px] font-semibold">{msg.title}</span>
        {msg.body ? <span className="block text-[13.5px] text-ra-graphite">{msg.body}</span> : null}
      </span>
      <button type="button" onClick={() => setMsg(null)} aria-label="Dismiss" className="w-7 h-7 -mr-1.5 inline-flex items-center justify-center rounded-[9px] text-ra-stone hover:text-ra-ink">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
