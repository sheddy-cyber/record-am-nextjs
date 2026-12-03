"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { passwordProblem } from "@/lib/authRules";
import { Button, Field, Notice, PasswordInput } from "@/components/ra/ui";
import PasswordStrength from "@/components/auth/PasswordStrength";

export default function ResetForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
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
      {error && (
        <Notice tone="danger" className="mb-4">
          {error}
        </Notice>
      )}
      <Field id="password" label="New password" hint="At least 8 characters, with letters and a number or symbol.">
        <PasswordInput
          id="password"
          name="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <PasswordStrength password={password} />
      <Field id="confirm" label="Confirm new password">
        <PasswordInput id="confirm" name="confirm" required minLength={8} autoComplete="new-password" />
      </Field>
      <Button type="submit" size="lg" full loading={busy} className="mt-2">
        Save password
      </Button>
    </form>
  );
}
