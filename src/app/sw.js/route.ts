import { SW_SOURCE } from "@/lib/swScript";

export const dynamic = "force-static";

// A new value on every deploy makes browsers see a changed worker and offer the update.
const VERSION = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 12) || `local-${Date.now().toString(36)}`;

export function GET() {
  return new Response(SW_SOURCE.replace("%VERSION%", VERSION), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
