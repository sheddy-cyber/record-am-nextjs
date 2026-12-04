import { NextResponse } from "next/server";
import { apiError, requireApproved } from "@/lib/server/session";
import { supabaseForRequest } from "@/lib/server/supabaseServer";

export const dynamic = "force-dynamic";

// The phone's business logo upload (lib/businessLogo.ts): the image goes to
// the business-logos bucket at <businessId>/logo-<time>.<ext>, the business
// points at it, and older logo files are removed. Done as the signed-in person,
// so the same storage and business rules as the phone decide who may.
const BUCKET = "business-logos";
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const done = (data: Record<string, unknown>) => NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });

/** Every file in the business's logo folder except the one to keep. Best effort, as on the phone. */
async function removeStale(supabase: Awaited<ReturnType<typeof supabaseForRequest>>, businessId: string, keep?: string) {
  try {
    const { data } = await supabase.storage.from(BUCKET).list(businessId, { limit: 1000 });
    const stale = (data ?? [])
      .map((f) => f.name)
      .filter((n) => n && !n.includes("/") && n !== ".emptyFolderPlaceholder")
      .map((n) => `${businessId}/${n}`)
      .filter((p) => p !== keep);
    if (stale.length) await supabase.storage.from(BUCKET).remove(stale);
  } catch {
    /* the next change tidies up */
  }
}

export async function POST(request: Request) {
  const guard = await requireApproved(request);
  if (!guard.ok) return guard.response;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError(400, "invalid", "Choose an image to upload.");
  }
  const businessId = String(form.get("businessId") ?? "");
  const file = form.get("file");
  if (!UUID.test(businessId)) return apiError(400, "invalid", "Business not found.");
  if (!(file instanceof File) || file.size === 0) return apiError(400, "invalid", "Choose an image to upload.");
  const ext = TYPES[file.type];
  if (!ext) return apiError(400, "invalid", "Use a PNG, JPG, WebP or GIF image.");
  if (file.size > MAX_BYTES) return apiError(400, "too_large", "Please choose an image smaller than 5 MB.");

  const supabase = await supabaseForRequest();
  const path = `${businessId}/logo-${Date.now()}.${ext}`;
  const up = await supabase.storage.from(BUCKET).upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: true });
  if (up.error) return apiError(403, "upload_failed", "The logo couldn't be uploaded. Only the owner or a manager can change it.");
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const saved = await supabase.from("businesses").update({ logo_url: url, updated_at: new Date().toISOString() }).eq("id", businessId).select("id");
  if (saved.error || !saved.data?.length) {
    await supabase.storage.from(BUCKET).remove([path]).then(undefined, () => undefined);
    return apiError(403, "save_failed", "The logo couldn't be saved. Only the owner or a manager can change it.");
  }
  await removeStale(supabase, businessId, path);
  return done({ logoUrl: url });
}

export async function DELETE(request: Request) {
  const guard = await requireApproved(request);
  if (!guard.ok) return guard.response;
  const businessId = new URL(request.url).searchParams.get("businessId") ?? "";
  if (!UUID.test(businessId)) return apiError(400, "invalid", "Business not found.");
  const supabase = await supabaseForRequest();
  const saved = await supabase.from("businesses").update({ logo_url: null, updated_at: new Date().toISOString() }).eq("id", businessId).select("id");
  if (saved.error || !saved.data?.length) return apiError(403, "save_failed", "Only the owner or a manager can change the logo.");
  await removeStale(supabase, businessId);
  return done({ logoUrl: null });
}
