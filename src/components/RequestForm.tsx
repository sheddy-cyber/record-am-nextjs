"use client";

import { useEffect, useRef, useState } from "react";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string };

const inputClass =
  "w-full rounded-xl border border-border bg-white px-4 py-3 text-[15px] text-ink placeholder:text-muted/70 outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 transition";

export default function RequestForm() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // When the form was first shown. Bots submit instantly; people take a few seconds.
  const shownAt = useRef<number>(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/access-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, elapsedMs: Date.now() - shownAt.current }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatus({ kind: "error", message: body.error ?? "Something went wrong. Please try WhatsApp or email instead." });
        return;
      }
      form.reset();
      setStatus({ kind: "sent" });
    } catch {
      setStatus({
        kind: "error",
        message: "We couldn't reach the server. Check your connection, or use the WhatsApp or email button above.",
      });
    }
  }

  if (status.kind === "sent") {
    return (
      <div role="status" className="max-w-3xl mx-auto bg-white text-ink rounded-3xl p-8 sm:p-10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)] text-center">
        <div className="w-12 h-12 rounded-full bg-success/15 text-success flex items-center justify-center mx-auto mb-4">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <h3 className="text-2xl font-black tracking-tight mb-2">Request received</h3>
        <p className="text-muted text-[15px] leading-relaxed">
          Thank you. I review every request personally and will contact you on the phone number or email you gave.
        </p>
      </div>
    );
  }

  const sending = status.kind === "sending";

  return (
    <form
      onSubmit={onSubmit}
      className="relative max-w-3xl mx-auto bg-white text-ink rounded-3xl p-6 sm:p-10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)]"
    >
      <h3 className="text-2xl sm:text-[28px] font-black tracking-tight mb-1">Request access here</h3>
      <p className="text-muted text-[14px] mb-7">It takes under a minute. Fields marked * are required.</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Your name *" htmlFor="ra-name">
          <input id="ra-name" name="name" required maxLength={100} autoComplete="name" className={inputClass} />
        </Field>
        <Field label="Phone or email *" htmlFor="ra-contact" hint="So I can reply to you">
          <input id="ra-contact" name="contact" required maxLength={120} autoComplete="email" className={inputClass} />
        </Field>
        <Field label="Business name *" htmlFor="ra-business">
          <input id="ra-business" name="businessName" required maxLength={120} autoComplete="organization" className={inputClass} />
        </Field>
        <Field label="Type of business" htmlFor="ra-type" hint="For example: provisions, pharmacy, phone accessories">
          <input id="ra-type" name="businessType" maxLength={80} className={inputClass} />
        </Field>
      </div>

      <fieldset className="mt-5">
        <legend className="text-[13px] font-bold text-ink mb-2">What would you like? *</legend>
        <div className="flex flex-wrap gap-2.5">
          {[
            ["android", "Android app"],
            ["web", "Web app (computer or phone browser)"],
            ["both", "Both"],
          ].map(([value, label], i) => (
            <label
              key={value}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-[14px] font-semibold cursor-pointer has-[:checked]:border-accent has-[:checked]:bg-accent-light"
            >
              <input type="radio" name="wants" value={value} required defaultChecked={i === 0} className="accent-[#ff6b35]" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="What do you want to use it for? *" htmlFor="ra-reason" className="mt-5">
        <textarea id="ra-reason" name="reason" required maxLength={500} rows={3} className={`${inputClass} resize-y`} />
      </Field>

      {/* Honeypot: hidden from people and screen readers. Bots that fill every field are rejected. */}
      <div aria-hidden="true" className="absolute -left-[10000px] top-auto w-px h-px overflow-hidden">
        <label htmlFor="ra-website">Website</label>
        <input id="ra-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <p className="mt-5 text-[12px] leading-relaxed text-muted">
        <strong className="text-ink">Privacy:</strong> I only use these details to review your request and contact you
        about Record Am. They are not shared or sold, and I delete them if your request is declined. Ask me on WhatsApp
        or email at any time to have them removed.
      </p>

      {status.kind === "error" && (
        <p role="alert" className="mt-4 rounded-xl bg-danger/10 text-danger text-[14px] font-semibold px-4 py-3">
          {status.message}
        </p>
      )}

      <button
        type="submit"
        disabled={sending}
        className="mt-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-accent hover:bg-accent-deep disabled:opacity-60 text-white px-8 py-4 rounded-2xl text-[16px] font-black transition-all shadow-[0_6px_20px_rgba(255,107,53,0.35)]"
      >
        {sending ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  className = "",
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`block ${className}`}>
      <label htmlFor={htmlFor} className="block text-[13px] font-bold text-ink mb-1.5">
        {label}
      </label>
      {children}
      {hint && <span className="block text-[12px] text-muted mt-1">{hint}</span>}
    </div>
  );
}
