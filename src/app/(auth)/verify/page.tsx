import type { Metadata } from "next";
import AuthShell, { AuthFooterLink } from "@/components/auth/AuthShell";
import VerifyForm from "./VerifyForm";

export const metadata: Metadata = { title: "Enter code · Record Am" };

export default async function VerifyPage({ searchParams }: PageProps<"/verify">) {
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email.slice(0, 200) : "";
  const type = params.type === "recovery" ? "recovery" : "signup";
  const inviteNote = typeof params.invite_note === "string" ? params.invite_note.slice(0, 200) : "";
  return (
    <AuthShell
      title={type === "recovery" ? "Check your email" : "Confirm your email"}
      subtitle={
        <>
          If an account exists for <strong className="font-semibold text-ra-ink">{email || "your email"}</strong>, we&apos;ve
          sent it a 6-digit code. It can take a few minutes; check spam too.
        </>
      }
      footer={<AuthFooterLink prompt="Wrong place?" action="Back to sign in" href="/login" />}
    >
      <VerifyForm email={email} type={type} inviteNote={inviteNote} />
    </AuthShell>
  );
}
