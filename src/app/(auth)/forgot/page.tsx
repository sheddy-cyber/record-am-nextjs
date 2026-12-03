"use client";

import Link from "next/link";
import { useState } from "react";
import AuthShell from "@/components/auth/AuthShell";
import { Field, Notice, SubmitButton, fieldClass } from "@/components/auth/FormBits";
import { api } from "@/lib/client/api";

export default function ForgotPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api<{ next: string }>("/api/auth/forgot", {
      body: { email: new FormData(e.currentTarget).get("email") },
    });
    if (res.ok) {
      window.location.assign(res.next);
      return;
    }
    setBusy(false);
    setError(res.error);
  }

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a code to set a new one."
      footer={<Link href="/login" className="text-accent font-bold hover:underline">Back to sign in</Link>}
    >
      <form onSubmit={onSubmit}>
        {error && <Notice kind="error">{error}</Notice>}
        <Field id="email" label="Email">
          <input id="email" name="email" type="email" required autoComplete="email" className={fieldClass} />
        </Field>
        <SubmitButton busy={busy}>Send code</SubmitButton>
      </form>
    </AuthShell>
  );
}
