"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { Field, Notice, SubmitButton, fieldClass } from "@/components/auth/FormBits";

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
      window.location.assign(res.next);
      return;
    }
    setBusy(false);
    setError({ message: res.error, unconfirmedEmail: res.code === "unconfirmed" ? email : undefined });
  }

  return (
    <form onSubmit={onSubmit}>
      {error && (
        <Notice kind="error">
          {error.message}{" "}
          {error.unconfirmedEmail && (
            <Link className="underline" href={`/verify?email=${encodeURIComponent(error.unconfirmedEmail)}`}>
              Enter code
            </Link>
          )}
        </Notice>
      )}
      <Field id="email" label="Email">
        <input id="email" name="email" type="email" required autoComplete="email" className={fieldClass} />
      </Field>
      <Field id="password" label="Password">
        <input id="password" name="password" type="password" required autoComplete="current-password" className={fieldClass} />
      </Field>
      <div className="flex justify-end -mt-1 mb-5">
        <Link href="/forgot" className="text-[13px] font-semibold text-navy hover:underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton busy={busy}>Sign in</SubmitButton>
    </form>
  );
}
