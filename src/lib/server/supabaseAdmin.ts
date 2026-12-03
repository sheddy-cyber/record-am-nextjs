import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "./env";

let admin: SupabaseClient | null = null;

/**
 * Supabase client with the service-role key. It bypasses row-level security,
 * so it is only used on the server for the access-control tables and admin
 * actions — never to read a business's records on a user's behalf.
 */
export function supabaseAdmin(): SupabaseClient {
  if (!admin) {
    admin = createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return admin;
}
