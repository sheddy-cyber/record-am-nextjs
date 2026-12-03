"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { Button, Field, Notice, TextInput } from "@/components/ra/ui";

export default function ForgotForm() {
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
    <form onSubmit={onSubmit}>
      {error && (
        <Notice tone="danger" className="mb-4">
          {error}
        </Notice>
      )}
      <Field id="email" label="Email">
        <TextInput id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Button type="submit" size="lg" full loading={busy} className="mt-2">
        Send code
      </Button>
    </form>
  );
}
