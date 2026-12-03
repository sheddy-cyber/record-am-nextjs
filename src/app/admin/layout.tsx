import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import RaRoot from "@/components/ra/RaRoot";
import { appMetadata, appViewport } from "@/lib/appMetadata";
import { getSessionUser, isAdmin } from "@/lib/server/session";

export const metadata: Metadata = { ...appMetadata, title: "Admin · Record Am" };
export const viewport = appViewport;
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  // Non-admins get a plain 404: the admin area isn't advertised.
  if (!(await isAdmin(user.id))) notFound();
  return <RaRoot>{children}</RaRoot>;
}
