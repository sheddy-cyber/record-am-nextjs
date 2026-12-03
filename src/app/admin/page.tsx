import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/server/session";
import AdminDashboard from "./AdminDashboard";

export default async function AdminPage() {
  const user = (await getSessionUser())!;
  // Admin data is only available after the two-factor check.
  if (user.aal !== "aal2") redirect("/admin/security");
  return <AdminDashboard email={user.email} />;
}
