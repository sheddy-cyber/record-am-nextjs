import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in · Record Am", robots: { index: false } };

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in"
      subtitle="Use the same email and password as the Record Am phone app."
      footer={
        <>
          New here? <Link href="/signup" className="text-accent font-bold hover:underline">Create an account</Link>
          {" · "}
          <Link href="/#request-access" className="text-accent font-bold hover:underline">Request access</Link>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
