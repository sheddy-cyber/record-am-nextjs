import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import SignOutButton from "@/components/auth/SignOutButton";
import { ButtonLink, Notice } from "@/components/ra/ui";
import { checkAccess, getSessionUser } from "@/lib/server/session";
import { emailRequestUrl, whatsappRequestUrl } from "@/config/contact";
import InviteForm from "./InviteForm";
import ClearOnBlocked from "./ClearOnBlocked";
import JoinTeamCard from "./JoinTeamCard";

export const metadata: Metadata = { title: "Access · Record Am" };
export const dynamic = "force-dynamic";

const COPY = {
  pending: {
    title: "Waiting for approval",
    body: "Your account is ready, but the web app is invite-only. You'll be able to use it here once your access is approved. Got an invite code? Enter it below.",
    tone: "info" as const,
  },
  rejected: {
    title: "Access not approved",
    body: "Your request to use the web app wasn't approved. If you think this is a mistake, get in touch.",
    tone: "warning" as const,
  },
  revoked: {
    title: "Access removed",
    body: "This account no longer has access to the web app, and anything it saved in this browser has been removed from this device. Your phone app is not affected.",
    tone: "danger" as const,
  },
} as const;

export default async function AccessPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const status = await checkAccess(user.id);
  if (status === "approved") redirect("/app");
  const copy = COPY[status];

  return (
    <AuthShell
      title={copy.title}
      subtitle={
        <>
          Signed in as <span className="font-medium text-ra-ink break-all">{user.email}</span>
        </>
      }
      footer={<SignOutButton />}
    >
      {status !== "pending" && <ClearOnBlocked />}
      <Notice tone={copy.tone} className="mb-6">
        {copy.body}
      </Notice>
      {status === "pending" && <InviteForm />}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-6">
        <ButtonLink href={whatsappRequestUrl()} variant="secondary" icon="phone" target="_blank" rel="noopener noreferrer" external>
          WhatsApp
        </ButtonLink>
        <ButtonLink href={emailRequestUrl()} variant="secondary" icon="mail" external>
          Email
        </ButtonLink>
      </div>
      {status === "pending" && <JoinTeamCard />}
    </AuthShell>
  );
}
