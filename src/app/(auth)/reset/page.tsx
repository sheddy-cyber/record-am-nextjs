import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { getSessionUser } from "@/lib/server/session";
import ResetForm from "./ResetForm";

export const metadata: Metadata = { title: "New password · Record Am", robots: { index: false } };

export default async function ResetPage() {
  // Only reachable with the session the reset code created.
  if (!(await getSessionUser())) redirect("/forgot");
  return (
    <AuthShell title="Choose a new password" subtitle="This changes your password for the phone app too.">
      <ResetForm />
    </AuthShell>
  );
}
