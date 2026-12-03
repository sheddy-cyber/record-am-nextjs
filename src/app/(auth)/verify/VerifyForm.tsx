"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { Field, Notice, SubmitButton, fieldClass } from "@/components/auth/FormBits";

const RESEND_SECONDS = 60;

export default function VerifyForm({
  email: initialEmail,
  type,
  inviteNote,
}: {
  email: string;
  type: "signup" | "recovery";
  inviteNote: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await api<{ next: string }>("/api/auth/verify", {
      body: { email: form.get("email"), code: form.get("code"), type },
    });
    if (res.ok) {
      window.location.assign(res.next);
      return;
    }
    setBusy(false);
    setError(res.error);
  }

  async function resend(email: string) {
    setInfo(null);
    setError(null);
    const res =
      type === "recovery"
        ? await api("/api/auth/forgot", { body: { email } })
        : await api("/api/auth/resend", { body: { email } });
    if (res.ok) {
      setInfo("A new code is on its way.");
      setWait(RESEND_SECONDS);
    } else setError(res.error);
  }

  return (
    <form onSubmit={onSubmit}>
      {inviteNote && <Notice kind="info">Your account was created, but the invite wasn&apos;t applied: {inviteNote}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {info && <Notice kind="success">{info}</Notice>}
      <Field id="email" label="Email">
        <input id="email" name="email" type="email" required defaultValue={initialEmail} autoComplete="email" className={fieldClass} />
      </Field>
      <Field id="code" label="6-digit code">
        <input
          id="code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6,10}"
          maxLength={10}
          className={`${fieldClass} font-mono text-[22px] tracking-[0.4em] text-center`}
        />
      </Field>
      <SubmitButton busy={busy}>{type === "recovery" ? "Continue" : "Confirm email"}</SubmitButton>
      <button
        type="button"
        disabled={wait > 0}
        onClick={(e) => resend(String(new FormData(e.currentTarget.form!).get("email") ?? ""))}
        className="w-full mt-3 py-2.5 text-[14px] font-bold text-navy disabled:text-muted/60 hover:underline disabled:no-underline"
      >
        {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
      </button>
    </form>
  );
}
