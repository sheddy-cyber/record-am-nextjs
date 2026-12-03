import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import SignOutButton from "@/components/auth/SignOutButton";
import { getSessionUser } from "@/lib/server/session";
import { supabaseForRequest } from "@/lib/server/supabaseServer";
import MfaForm from "./MfaForm";

export default async function AdminSecurityPage() {
  const user = (await getSessionUser())!;
  if (user.aal === "aal2") redirect("/admin");
  const supabase = await supabaseForRequest();
  const { data } = await supabase.auth.mfa.listFactors();
  const enrolled = Boolean(data?.totp?.some((f) => f.status === "verified"));
  return (
    <AuthShell
      title={enrolled ? "Two-factor check" : "Set up two-factor sign-in"}
      subtitle={
        enrolled
          ? "Enter the 6-digit code from your authenticator app to open the admin area."
          : "The admin area needs a second step. Scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or Authy), then enter the code it shows."
      }
      footer={<SignOutButton />}
    >
      <MfaForm enrolled={enrolled} />
    </AuthShell>
  );
}
