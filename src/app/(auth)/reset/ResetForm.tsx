"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { passwordProblem } from "@/lib/authRules";
import { Field, Notice, SubmitButton, fieldClass } from "@/components/auth/FormBits";

export default function ResetForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== form.get("confirm")) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const res = await api<{ next: string }>("/api/auth/reset", { body: { password } });
    if (res.ok) {
      window.location.assign(res.next);
      return;
    }
    setBusy(false);
    setError(res.error);
  }

  return (
    <form onSubmit={onSubmit}>
      {error && <Notice kind="error">{error}</Notice>}
      <Field id="password" label="New password" hint="At least 8 characters, with letters and a number or symbol.">
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
      </Field>
      <Field id="confirm" label="Confirm new password">
        <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
      </Field>
      <SubmitButton busy={busy}>Save password</SubmitButton>
    </form>
  );
}
