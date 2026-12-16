"use client";

import { useState } from "react";
import { useAppSession } from "@/components/app/AppSession";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import Sheet from "@/components/app/Sheet";
import { showToast } from "@/components/app/Toast";
import Icon from "@/components/ra/Icon";
import { signOutEverywhereLocal } from "@/lib/client/clearLocalData";
import { Badge, Button, Field, Notice, PasswordInput, TextInput } from "@/components/ra/ui";
import { db, dbMessage } from "@/lib/client/db";
import { buildProfileUpdate, submitBatch } from "@/lib/data/save";
import { initialsOf } from "@/lib/data/team";
import { useLoader } from "@/lib/data/useLoader";
import { ROLE_LABEL } from "@/lib/shared/constants";

/** The phone's My Profile: your name and phone, role and staff ID, and your password. */
export default function ProfilePage() {
  const b = useBusiness();
  const { session } = useAppSession();
  const profile = useLoader(`profile:${b.userId}`, async () => {
    const { data, error } = await db().from("user_profiles").select("full_name, phone, created_at").eq("id", b.userId).maybeSingle();
    if (error) throw error;
    return (data ?? { full_name: "", phone: "" }) as { full_name: string | null; phone: string | null; created_at?: string };
  });
  return (
    <>
      <PageHeader title="My profile" subtitle={session.email} />
      <div className="max-w-[640px] flex flex-col gap-5 xl:max-w-none xl:block xl:columns-2 xl:gap-6 xl:[&>*]:break-inside-avoid xl:[&>*]:mb-6">
        <div className="rounded-[22px] bg-ra-paper-deep p-5 flex items-center gap-4">
          <span className="w-14 h-14 rounded-full bg-ra-brand-tint text-ra-brand-text text-[18px] font-semibold inline-flex items-center justify-center shrink-0">
            {initialsOf(profile.data?.full_name || session.fullName || session.email)}
          </span>
          <div className="min-w-0">
            <p className="text-[18px] font-semibold truncate">{profile.data?.full_name || session.fullName || "Your account"}</p>
            <p className="text-[14px] text-ra-stone flex items-center gap-2 flex-wrap">
              <Badge tone="brand">{ROLE_LABEL[b.role] ?? b.role}</Badge>
              {b.business.name}
              {b.staffId ? <span className="font-mono">· ID {b.staffId}</span> : null}
            </p>
          </div>
        </div>
        {profile.data ? <DetailsForm key={`${profile.data.full_name}|${profile.data.phone}`} initial={profile.data} onSaved={profile.reload} /> : <p className="text-[14px] text-ra-stone">Loading…</p>}
        <PasswordForm />
        <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
          <h2 className="text-[13px] font-medium text-ra-stone mb-2">Account Info</h2>
          <dl>
            {[
              ...(b.staffId ? [{ label: "Staff ID", value: b.staffId, copy: true }] : []),
              ...(b.branch.name ? [{ label: "Branch", value: b.branch.name }] : []),
              { label: "Email", value: session.email || "-" },
              {
                label: "Member since",
                value: profile.data?.created_at ? new Date(profile.data.created_at).toLocaleDateString("en-NG", { year: "numeric", month: "long" }) : "-",
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 py-2.5 border-b border-ra-line last:border-0">
                <dt className="text-[13px] text-ra-graphite">{row.label}</dt>
                <dd className="text-[13px] font-medium text-right truncate flex items-center gap-2">
                  {row.value}
                  {"copy" in row && row.copy ? (
                    <button
                      type="button"
                      aria-label="Copy staff ID"
                      onClick={() => navigator.clipboard?.writeText(row.value).then(() => showToast("Staff ID copied"))}
                      className="w-7 h-7 inline-flex items-center justify-center rounded-[8px] text-ra-stone hover:text-ra-ink hover:bg-ra-wash"
                    >
                      <Icon name="copy" size={14} />
                    </button>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <DangerZone />
      </div>
    </>
  );
}

function DetailsForm({ initial, onSaved }: { initial: { full_name: string | null; phone: string | null }; onSaved: () => void }) {
  const b = useBusiness();
  const locked = b.role !== "owner" && b.role !== "manager" && Boolean(initial.full_name?.trim());
  const [name, setName] = useState(initial.full_name ?? "");
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      const state = await submitBatch(buildProfileUpdate(locked ? (initial.full_name ?? "") : name, phone), { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      setMessage({ tone: "success", text: state === "synced" ? "Profile updated." : "Saved on this device. It will sync when you're back online." });
      onSaved();
    } catch (err) {
      setMessage({ tone: "danger", text: dbMessage(err as { message?: string }, "Your profile couldn't be saved. Try again.") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5 flex flex-col gap-4">
      <h2 className="text-[16px] font-semibold">Your details</h2>
      <Field id="pfn" label="Full name" required hint={locked ? "Ask your business owner or manager to change your name in Team." : undefined} className="mb-0">
        <TextInput id="pfn" value={name} onChange={(e) => setName(e.target.value)} disabled={locked} maxLength={80} />
      </Field>
      <Field id="pfp" label="Phone number" className="mb-0">
        <TextInput id="pfp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08012345678" maxLength={20} />
      </Field>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <Button type="submit" size="lg" full loading={busy}>
        Save profile
      </Button>
    </form>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!next) return setMessage({ tone: "danger", text: "Enter a new password." });
    if (next !== again) return setMessage({ tone: "danger", text: "The new passwords don't match." });
    setBusy(true);
    try {
      const res = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, password: next }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Your password couldn't be changed.");
      setCurrent("");
      setNext("");
      setAgain("");
      setMessage({ tone: "success", text: "Password changed. Use the new one next time you sign in, on the web and in the app." });
    } catch (err) {
      setMessage({ tone: "danger", text: navigator.onLine ? (err as Error).message : "You're offline. Connect to the internet to change your password." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5 flex flex-col gap-4">
      <h2 className="text-[16px] font-semibold">Change password</h2>
      <Field id="pwc" label="Current password" className="mb-0">
        <PasswordInput id="pwc" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="pwn" label="New password" className="mb-0">
          <PasswordInput id="pwn" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field id="pwa" label="Confirm new password" className="mb-0">
          <PasswordInput id="pwa" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </Field>
      </div>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <Button type="submit" size="lg" full variant="secondary" loading={busy}>
        Update password
      </Button>
    </form>
  );
}

/** The phone's Danger Zone: delete your account, after a clear warning. */
function DangerZone() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    const { error: err } = await db().rpc("delete_my_account");
    if (err) {
      setError(dbMessage(err, "Your account couldn't be deleted. Try again."));
      setBusy(false);
      return;
    }
    await signOutEverywhereLocal();
  };
  return (
    <section className="rounded-[18px] bg-ra-card border border-ra-red-border p-4 sm:p-5 mb-6">
      <h2 className="text-[15px] font-bold text-ra-red-text mb-2">Danger Zone</h2>
      <p className="text-[13px] text-ra-graphite mb-4">Permanently delete your account and all associated data. This action cannot be undone.</p>
      <Button variant="danger-soft" icon="trash-2" full onClick={() => setAsking(true)}>
        Delete Account
      </Button>
      {asking && (
        <Sheet title="Delete Account" onClose={() => !busy && setAsking(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            This cannot be undone. If you are the sole owner, your business and its records will be deleted. Team members keep the business history, but their name is removed from old records.
            Owners of shared businesses must transfer ownership or remove active members first.
          </p>
          {error && <Notice tone="danger" className="mb-4">{error}</Notice>}
          <div className="flex gap-2.5">
            <Button variant="secondary" full disabled={busy} onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button variant="danger" full loading={busy} onClick={remove}>
              Delete
            </Button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
