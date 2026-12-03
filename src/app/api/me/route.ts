import { NextResponse } from "next/server";
import { checkAccess, getSessionUser, isAdmin } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Who is signed in and whether they may use the web app. Never cached. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ signedIn: false }, { status: 401, headers });
  const [status, admin] = await Promise.all([checkAccess(user.id), isAdmin(user.id)]);
  return NextResponse.json(
    { signedIn: true, userId: user.id, email: user.email, fullName: user.fullName, status, isAdmin: admin, aal: user.aal },
    { status: status === "approved" ? 200 : 403, headers },
  );
}
