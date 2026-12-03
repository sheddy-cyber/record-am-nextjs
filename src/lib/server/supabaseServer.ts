import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { serverEnv } from "./env";

/**
 * The cookie options every Supabase session cookie gets. httpOnly keeps the
 * tokens out of reach of page scripts: the browser never talks to Supabase
 * directly, only to this website's server.
 */
export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

/**
 * Supabase client acting as the signed-in user (row-level security applies).
 * In Server Components cookies can't be written, so token refreshes there are
 * skipped; proxy.ts and route handlers persist them.
 */
export async function supabaseForRequest() {
  const cookieStore = await cookies();
  return createServerClient(serverEnv.supabaseUrl, serverEnv.supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) {
            cookieStore.set(name, value, { ...options, ...sessionCookieOptions });
          }
        } catch {
          // Called from a Server Component: proxy.ts refreshes the cookies instead.
        }
      },
    },
    auth: { flowType: "pkce", detectSessionInUrl: false },
  });
}
