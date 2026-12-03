import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import SignOutButton from "@/components/auth/SignOutButton";
import { getSessionUser, isAdmin } from "@/lib/server/session";

export default async function AppHome() {
  const user = (await getSessionUser())!;
  const admin = await isAdmin(user.id);
  return (
    <AuthShell
      title="You're approved"
      subtitle={
        <>
          Signed in as <strong className="text-ink">{user.email}</strong>
        </>
      }
      footer={<SignOutButton />}
    >
      <p className="text-[15px] text-ink leading-relaxed">
        Your account has access to the Record Am web app. The app screens are being added next.
      </p>
      {admin && (
        <Link
          href="/admin"
          className="mt-6 w-full inline-flex justify-center bg-dark hover:bg-dark-surface text-white px-6 py-3.5 rounded-xl text-[15px] font-black"
        >
          Open admin area
        </Link>
      )}
    </AuthShell>
  );
}
