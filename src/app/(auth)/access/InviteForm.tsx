"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { Button, Field, Notice, TextInput } from "@/components/ra/ui";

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
    <form onSubmit={onSubmit}>
      {error && (
        <Notice tone="danger" className="mb-4">
          {error}
        </Notice>
      )}
      <Field id="code" label="Invite code">
        <TextInput
          id="code"
          name="code"
          required
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          className="font-mono uppercase tracking-wider"
        />
      </Field>
      <Button type="submit" size="lg" full loading={busy}>
        Use invite
      </Button>
    </form>
  );
}
