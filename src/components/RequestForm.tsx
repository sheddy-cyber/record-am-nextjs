"use client";

import { useEffect, useRef, useState } from "react";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string };

const inputClass =
  "w-full min-h-12 rounded-[14px] border border-ra-line bg-ra-paper px-4 py-3 text-[16px] text-ra-ink placeholder:text-ra-pebble outline-none focus:border-ra-brand focus:ring-2 focus:ring-ra-brand/20 transition";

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
      <div role="status" className="rounded-[24px] bg-ra-card border border-ra-line p-8 sm:p-10 text-center">
        <div className="w-12 h-12 rounded-full bg-ra-green-tint text-ra-green-text flex items-center justify-center mx-auto mb-4">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <h3 className="text-[24px] font-semibold tracking-[-0.6px] mb-2">Request received</h3>
        <p className="text-ra-graphite text-[15.5px] leading-relaxed">
          Thank you. I review every request personally and will contact you on the phone number or email you gave.
        </p>
      </div>
    );
  }

  const sending = status.kind === "sending";

  return (
    <form
      onSubmit={onSubmit}
      className="relative rounded-[24px] bg-ra-card border border-ra-line p-6 sm:p-8"
    >
      <h3 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.6px] mb-1">Tell me about your shop</h3>
      <p className="text-ra-stone text-[14px] mb-7">It takes under a minute. Fields marked * are required.</p>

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
        <legend className="text-[13.5px] font-medium text-ra-graphite mb-2">What would you like? *</legend>
        <div className="flex flex-wrap gap-2.5">
          {[
            ["android", "Android app"],
            ["web", "Web app (computer or phone browser)"],
            ["both", "Both"],
          ].map(([value, label], i) => (
            <label
              key={value}
              className="inline-flex items-center gap-2 rounded-[12px] border border-ra-line px-4 py-2.5 text-[14.5px] font-medium cursor-pointer has-[:checked]:border-ra-brand has-[:checked]:bg-ra-brand-tint"
            >
              <input type="radio" name="wants" value={value} required defaultChecked={i === 0} className="accent-[#005f73]" />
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

      <p className="mt-5 text-[13px] leading-relaxed text-ra-stone">
        <strong className="text-ra-ink font-semibold">Privacy:</strong> I only use these details to review your request and contact you
        about Record Am. They are not shared or sold, and I delete them if your request is declined. Ask me on WhatsApp
        or email at any time to have them removed.
      </p>

      {status.kind === "error" && (
        <p role="alert" className="mt-4 rounded-[14px] bg-ra-red-tint text-ra-red-text text-[14px] font-medium px-4 py-3">
          {status.message}
        </p>
      )}

      <button
        type="submit"
        disabled={sending}
        className="mt-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[54px] px-7 rounded-2xl bg-ra-ink text-ra-on-ink text-[16.5px] font-semibold hover:opacity-90 active:scale-[0.97] disabled:opacity-50 transition"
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
      <label htmlFor={htmlFor} className="block text-[13.5px] font-medium text-ra-graphite mb-1.5 ml-0.5">
        {label}
      </label>
      {children}
      {hint && <span className="block text-[12.5px] text-ra-stone mt-1 ml-0.5">{hint}</span>}
    </div>
  );
}
