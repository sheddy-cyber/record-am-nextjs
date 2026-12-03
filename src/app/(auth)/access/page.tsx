import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import SignOutButton from "@/components/auth/SignOutButton";
import { checkAccess, getSessionUser } from "@/lib/server/session";
import { emailRequestUrl, whatsappRequestUrl } from "@/config/contact";
import InviteForm from "./InviteForm";
import ClearOnBlocked from "./ClearOnBlocked";

export const metadata: Metadata = { title: "Access · Record Am", robots: { index: false } };
export const dynamic = "force-dynamic";

const COPY = {
  pending: {
    title: "Waiting for approval",
    body: "Your account is set up, but the web app is invite-only. Once your access is approved you'll be able to use it here. If you were sent an invite code, enter it below.",
  },
  rejected: {
    title: "Access not approved",
    body: "Your request to use the web app wasn't approved. If you think this is a mistake, get in touch.",
  },
  revoked: {
    title: "Access removed",
    body: "This account no longer has access to the web app. Any records saved in this browser have been removed from this device. Get in touch if you think this is a mistake.",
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
          Signed in as <strong className="text-ink">{user.email}</strong>
        </>
      }
      footer={<SignOutButton />}
    >
      {status !== "pending" && <ClearOnBlocked />}
      <p className="text-[15px] text-ink leading-relaxed mb-6">{copy.body}</p>
      {status === "pending" && <InviteForm />}
      <div className="flex flex-col sm:flex-row gap-2.5 mt-6">
        <a
          href={whatsappRequestUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 text-center bg-[#25D366] hover:bg-[#20ba59] text-white px-4 py-3 rounded-xl text-[14px] font-bold"
        >
          Message on WhatsApp
        </a>
        <a href={emailRequestUrl()} className="flex-1 text-center bg-dark hover:bg-dark-surface text-white px-4 py-3 rounded-xl text-[14px] font-bold">
          Send an email
        </a>
      </div>
    </AuthShell>
  );
}
