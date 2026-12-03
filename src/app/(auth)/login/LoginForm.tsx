"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { clearPendingSignOut } from "@/lib/client/clearLocalData";
import { AccentLink } from "@/components/auth/AuthShell";
import { Button, Field, Notice, PasswordInput, TextInput } from "@/components/ra/ui";

export default function LoginForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; unconfirmedEmail?: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "");
    setBusy(true);
    setError(null);
    const res = await api<{ next: string }>("/api/auth/login", {
      body: { email, password: form.get("password") },
    });
    if (res.ok) {
      clearPendingSignOut();
      window.location.assign(res.next);
      return;
    }
    setBusy(false);
    setError({ message: res.error, unconfirmedEmail: res.code === "unconfirmed" ? email : undefined });
  }

  return (
    <form onSubmit={onSubmit} noValidate={false}>
      {error && (
        <Notice tone="danger" className="mb-5">
          {error.message}{" "}
          {error.unconfirmedEmail && (
            <Link className="font-semibold underline" href={`/verify?email=${encodeURIComponent(error.unconfirmedEmail)}`}>
              Enter code
            </Link>
          )}
        </Notice>
      )}
      <Field id="email" label="Email">
        <TextInput id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field id="password" label="Password">
        <PasswordInput id="password" name="password" required autoComplete="current-password" placeholder="Your password" />
      </Field>
      <div className="-mt-1 mb-7">
        <AccentLink href="/forgot">Forgot password?</AccentLink>
      </div>
      <Button type="submit" size="lg" full loading={busy}>
        Sign in
      </Button>
    </form>
  );
}
