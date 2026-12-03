import type { Metadata } from "next";
import AuthShell, { AuthFooterLink } from "@/components/auth/AuthShell";
import OfflineNotice from "@/components/auth/OfflineNotice";
import ForgotForm from "./ForgotForm";

export const metadata: Metadata = { title: "Reset password · Record Am" };

export default function ForgotPage() {
  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we'll send you a code to choose a new one."
      notice={<OfflineNotice text="You're offline. Resetting a password needs a connection." />}
      footer={<AuthFooterLink prompt="Remembered it?" action="Back to sign in" href="/login" />}
    >
      <ForgotForm />
    </AuthShell>
  );
}
