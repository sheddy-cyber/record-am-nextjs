"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { passwordProblem } from "@/lib/authRules";
import { Button, Field, Notice, PasswordInput, TextInput } from "@/components/ra/ui";
import PasswordStrength from "@/components/auth/PasswordStrength";

export default function SignupForm({ invite }: { invite: string }) {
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
      {error && (
        <Notice tone="danger" className="mb-5">
          {error}
        </Notice>
      )}
      <Field id="fullName" label="Full name">
        <TextInput id="fullName" name="fullName" required maxLength={100} autoComplete="name" placeholder="Your name" />
      </Field>
      <Field id="phone" label="Phone number (optional)">
        <TextInput id="phone" name="phone" type="tel" maxLength={30} autoComplete="tel" placeholder="0803 000 0000" />
      </Field>
      <Field id="email" label="Email">
        <TextInput id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field id="password" label="Password" hint="At least 8 characters, with letters and a number or symbol.">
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
      <Field id="confirm" label="Confirm password">
        <PasswordInput id="confirm" name="confirm" required minLength={8} autoComplete="new-password" />
      </Field>
      <Field id="invite" label="Invite code (if you have one)">
        <TextInput
          id="invite"
          name="invite"
          defaultValue={invite}
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          className="font-mono uppercase tracking-wider"
        />
      </Field>
      <p className="text-[13px] leading-[18px] text-ra-stone mb-6">
        This is the same account as the Record Am phone app. We&apos;ll email you a 6-digit code to confirm your address.
      </p>
      <Button type="submit" size="lg" full loading={busy}>
        Create account
      </Button>
    </form>
  );
}
