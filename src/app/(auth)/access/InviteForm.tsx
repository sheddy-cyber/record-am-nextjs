"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { Field, Notice, SubmitButton, fieldClass } from "@/components/auth/FormBits";

export default function InviteForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api<{ next: string }>("/api/auth/invite", {
      body: { code: new FormData(e.currentTarget).get("code") },
    });
    if (res.ok) {
      window.location.assign(res.next);
      return;
    }
    setBusy(false);
    setError(res.error);
  }

  return (
    <form onSubmit={onSubmit} className="border-t border-border pt-6">
      {error && <Notice kind="error">{error}</Notice>}
      <Field id="code" label="Invite code">
        <input
          id="code"
          name="code"
          required
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          className={`${fieldClass} font-mono uppercase tracking-wider`}
        />
      </Field>
      <SubmitButton busy={busy}>Use invite</SubmitButton>
    </form>
  );
}
