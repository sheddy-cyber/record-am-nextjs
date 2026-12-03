import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import VerifyForm from "./VerifyForm";

export const metadata: Metadata = { title: "Enter code · Record Am", robots: { index: false } };

export default async function VerifyPage({ searchParams }: PageProps<"/verify">) {
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email.slice(0, 200) : "";
  const type = params.type === "recovery" ? "recovery" : "signup";
  const inviteNote = typeof params.invite_note === "string" ? params.invite_note.slice(0, 200) : "";
  return (
    <AuthShell
      title={type === "recovery" ? "Reset your password" : "Confirm your email"}
      subtitle={
        <>
          If an account exists for <strong className="text-ink">{email || "your email"}</strong>, we&apos;ve sent it a
          6-digit code. Enter it below. Check your spam folder if it hasn&apos;t arrived in a few minutes.
        </>
      }
      footer={<Link href="/login" className="text-accent font-bold hover:underline">Back to sign in</Link>}
    >
      <VerifyForm email={email} type={type} inviteNote={inviteNote} />
    </AuthShell>
  );
}
