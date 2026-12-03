import type { Metadata } from "next";
import { redirect } from "next/navigation";
import RaRoot from "@/components/ra/RaRoot";
import AppShell from "@/components/app/AppShell";
import { appMetadata, appViewport } from "@/lib/appMetadata";
import { checkAccess, getSessionUser } from "@/lib/server/session";

export const metadata: Metadata = { ...appMetadata, title: "Record Am" };
export const viewport = appViewport;
export const dynamic = "force-dynamic";

/**
 * Online guard for the app's pages. The HTML sent from here carries no
 * account data (that comes from /api/me and, later, the data API), so the
 * service worker may keep it for offline use. AppShell repeats the check in
 * the browser, and every data request is checked again on the server.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if ((await checkAccess(user.id)) !== "approved") redirect("/access");
  return (
    <RaRoot>
      <AppShell>{children}</AppShell>
    </RaRoot>
  );
}
