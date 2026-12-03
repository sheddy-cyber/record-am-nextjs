import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { getSessionUser } from "@/lib/server/session";
import ResetForm from "./ResetForm";

export const metadata: Metadata = { title: "New password · Record Am" };

export default async function ResetPage() {
  // Only reachable with the session the reset code created.
  if (!(await getSessionUser())) redirect("/forgot");
  return (
    <AuthShell title="Choose a new password" subtitle="This also changes the password you use in the phone app.">
      <ResetForm />
    </AuthShell>
  );
}
