import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { checkAccess, getSessionUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Record Am", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Online guard for the web app's pages. Data endpoints check again on every request. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if ((await checkAccess(user.id)) !== "approved") redirect("/access");
  return children;
}
