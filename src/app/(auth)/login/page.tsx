import type { Metadata } from "next";
import AuthShell, { AuthFooterLink } from "@/components/auth/AuthShell";
import OfflineNotice from "@/components/auth/OfflineNotice";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in · Record Am" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in with the same email and password you use in the Record Am app."
      notice={<OfflineNotice />}
      footer={<AuthFooterLink prompt="New to Record Am?" action="Create an account" href="/signup" />}
    >
      <LoginForm />
    </AuthShell>
  );
}
