import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server setting ${name}. Add it to .env.local and to Vercel's environment variables.`);
  return value;
}

/** Server-only settings. None of these are ever sent to the browser. */
export const serverEnv = {
  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseAnonKey() {
    return required("SUPABASE_ANON_KEY");
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get ipHashSecret() {
    return required("IP_HASH_SECRET");
  },
};
