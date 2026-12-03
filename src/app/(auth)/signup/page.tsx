import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import SignupForm from "./SignupForm";

export const metadata: Metadata = { title: "Create account · Record Am", robots: { index: false } };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" ? params.invite.slice(0, 40) : "";
  return (
    <AuthShell
      title="Create your account"
      subtitle={
        invite ? (
          "Your invite is filled in below. Your account will be ready as soon as you confirm your email."
        ) : (
          <>
            The web app is invite-only. You can create an account now, but it stays pending until it&apos;s
            approved. Already use the phone app? <Link href="/login" className="text-accent font-bold">Sign in</Link> instead.
          </>
        )
      }
      footer={
        <>
          Have an account? <Link href="/login" className="text-accent font-bold hover:underline">Sign in</Link>
        </>
      }
    >
      <SignupForm invite={invite} />
    </AuthShell>
  );
}
