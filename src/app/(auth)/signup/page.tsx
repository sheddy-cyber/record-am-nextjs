import type { Metadata } from "next";
import AuthShell, { AuthFooterLink } from "@/components/auth/AuthShell";
import OfflineNotice from "@/components/auth/OfflineNotice";
import SignupForm from "./SignupForm";

export const metadata: Metadata = { title: "Create account · Record Am" };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" ? params.invite.slice(0, 40) : "";
  return (
    <AuthShell
      title="Create your account"
      subtitle={
        invite
          ? "Your invite is filled in. Your account is ready as soon as you confirm your email."
          : "The web app is invite-only. You can create an account now; it stays pending until it's approved."
      }
      notice={<OfflineNotice text="You're offline. Creating an account needs a connection." />}
      footer={<AuthFooterLink prompt="Already use Record Am?" action="Sign in" href="/login" />}
    >
      <SignupForm invite={invite} />
    </AuthShell>
  );
}
