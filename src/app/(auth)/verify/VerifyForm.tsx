"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { clearPendingSignOut } from "@/lib/client/clearLocalData";
import { Button, Field, Notice, TextInput } from "@/components/ra/ui";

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
      clearPendingSignOut();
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
      type === "recovery" ? await api("/api/auth/forgot", { body: { email } }) : await api("/api/auth/resend", { body: { email } });
    if (res.ok) {
      setInfo("A new code is on its way.");
      setWait(RESEND_SECONDS);
    } else setError(res.error);
  }

  return (
    <form onSubmit={onSubmit}>
      {inviteNote && (
        <Notice tone="warning" className="mb-4">
          Your account was created, but the invite wasn&apos;t applied: {inviteNote}
        </Notice>
      )}
      {error && (
        <Notice tone="danger" className="mb-4">
          {error}
        </Notice>
      )}
      {info && (
        <Notice tone="success" className="mb-4">
          {info}
        </Notice>
      )}
      <Field id="email" label="Email">
        <TextInput id="email" name="email" type="email" required defaultValue={initialEmail} autoComplete="email" />
      </Field>
      <Field id="code" label="6-digit code">
        <TextInput
          id="code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6,10}"
          maxLength={10}
          placeholder="000000"
          className="ra-num text-[24px] tracking-[0.45em] text-center font-medium"
        />
      </Field>
      <Button type="submit" size="lg" full loading={busy} className="mt-2">
        {type === "recovery" ? "Continue" : "Confirm email"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        full
        disabled={wait > 0}
        className="mt-2"
        onClick={(e) => resend(String(new FormData(e.currentTarget.form!).get("email") ?? ""))}
      >
        {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
      </Button>
    </form>
  );
}
