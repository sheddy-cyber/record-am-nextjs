"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { passwordProblem } from "@/lib/authRules";
import { Field, Notice, SubmitButton, fieldClass } from "@/components/auth/FormBits";

export default function SignupForm({ invite }: { invite: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== form.get("confirm")) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await api<{ next: string; inviteMessage?: string }>("/api/auth/signup", {
      body: {
        fullName: form.get("fullName"),
        phone: form.get("phone"),
        email: form.get("email"),
        password,
        invite: form.get("invite"),
      },
    });
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    const next = res.inviteMessage ? `${res.next}&invite_note=${encodeURIComponent(res.inviteMessage)}` : res.next;
    window.location.assign(next);
  }

  return (
    <form onSubmit={onSubmit}>
      {error && <Notice kind="error">{error}</Notice>}
      <Field id="fullName" label="Full name">
        <input id="fullName" name="fullName" required maxLength={100} autoComplete="name" className={fieldClass} />
      </Field>
      <Field id="phone" label="Phone number (optional)">
        <input id="phone" name="phone" type="tel" maxLength={30} autoComplete="tel" className={fieldClass} />
      </Field>
      <Field id="email" label="Email">
        <input id="email" name="email" type="email" required autoComplete="email" className={fieldClass} />
      </Field>
      <Field id="password" label="Password" hint="At least 8 characters, with letters and a number or symbol.">
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
      </Field>
      <Field id="confirm" label="Confirm password">
        <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
      </Field>
      <Field id="invite" label="Invite code (if you have one)">
        <input
          id="invite"
          name="invite"
          defaultValue={invite}
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          className={`${fieldClass} font-mono uppercase tracking-wider`}
        />
      </Field>
      <p className="text-[12px] text-muted mb-5 leading-relaxed">
        This is the same account as the Record Am phone app. We&apos;ll email you a 6-digit code to confirm your address.
      </p>
      <SubmitButton busy={busy}>Create account</SubmitButton>
    </form>
  );
}
