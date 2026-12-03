"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import SignOutButton from "@/components/auth/SignOutButton";
import { OWNER_NAME } from "@/config/contact";

type Request = {
  id: string;
  name: string;
  business_name: string;
  business_type: string | null;
  contact: string;
  wants: "android" | "web" | "both";
  reason: string;
  status: "new" | "contacted" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};
type Account = {
  user_id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  created_at: string;
  email_confirmed: boolean;
  last_sign_in_at: string | null;
  business_name: string | null;
  role: string | null;
  own_status: string | null;
  effective_status: "approved" | "pending" | "rejected" | "revoked";
  source: string | null;
  approved_at: string | null;
  revoked_at: string | null;
  last_seen_at: string | null;
  is_admin: boolean;
};
type Invite = {
  id: string;
  email: string | null;
  note: string | null;
  request_id: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  used_by_email: string | null;
  cancelled_at: string | null;
  state: "active" | "used" | "cancelled" | "expired";
};
type Event = { id: number; created_at: string; action: string; actor_email: string | null; user_email: string | null; detail: string | null };
type Overview = { requests: Request[]; accounts: Account[]; invites: Invite[]; events: Event[]; me: string };
type NewInvite = { code: string; link: string; email?: string; phone?: string; name?: string };

const fmt = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "—";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
/** WhatsApp wants international digits: 0803… → 234803… */
const waNumber = (v: string) => {
  const digits = v.replace(/\D/g, "");
  if (digits.length < 7) return null;
  if (digits.startsWith("0") && digits.length === 11) return `234${digits.slice(1)}`;
  return digits;
};

const badge: Record<string, string> = {
  approved: "bg-success/15 text-[#1e8449]",
  active: "bg-success/15 text-[#1e8449]",
  pending: "bg-[#f5b041]/20 text-[#9a6206]",
  new: "bg-accent-light text-accent-deep",
  contacted: "bg-navy/10 text-navy",
  rejected: "bg-danger/10 text-danger",
  revoked: "bg-danger/10 text-danger",
  cancelled: "bg-surface-dim text-muted",
  expired: "bg-surface-dim text-muted",
  used: "bg-navy/10 text-navy",
};

function Badge({ value, label }: { value: string; label?: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide ${badge[value] ?? "bg-surface-dim text-muted"}`}>
      {label ?? value}
    </span>
  );
}

const btn = "px-3 py-1.5 rounded-lg text-[13px] font-bold border transition disabled:opacity-50";
const btnPrimary = `${btn} bg-accent border-accent text-white hover:bg-accent-deep`;
const btnGhost = `${btn} bg-white border-border text-ink hover:border-border-dark`;
const btnDanger = `${btn} bg-white border-danger/40 text-danger hover:bg-danger/5`;

export default function AdminDashboard({ email }: { email: string }) {
  const [tab, setTab] = useState<"requests" | "accounts" | "invites" | "activity">("requests");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newInvite, setNewInvite] = useState<NewInvite | null>(null);

  const load = useCallback(async () => {
    const res = await api<Overview>("/api/admin/overview");
    if (res.ok) {
      setData(res);
      setError(null);
    } else if (res.code === "mfa_required" || res.status === 401) {
      window.location.assign("/admin/security");
    } else setError(res.error);
  }, []);

  useEffect(() => {
    // Initial load from the server; the effect only starts the fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function act(key: string, url: string, body: Record<string, unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return null;
    setBusy(key);
    const res = await api<Record<string, unknown>>(url, { body });
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    await load();
    return res;
  }

  async function createInvite(opts: { email?: string; note?: string; days?: number; requestId?: string; phone?: string; name?: string }) {
    const res = await act(`invite:${opts.requestId ?? "new"}`, "/api/admin/invite", {
      email: opts.email,
      note: opts.note,
      days: opts.days ?? 7,
      requestId: opts.requestId,
    });
    if (res) setNewInvite({ code: String(res.code), link: String(res.link), email: opts.email, phone: opts.phone, name: opts.name });
  }

  const counts = useMemo(
    () => ({
      newRequests: data?.requests.filter((r) => r.status === "new").length ?? 0,
      pending: data?.accounts.filter((a) => a.effective_status === "pending" && a.last_seen_at).length ?? 0,
    }),
    [data],
  );

  return (
    <div className="min-h-screen bg-surface">
      <header className="bg-card border-b border-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-warm border border-[#dde8f0] flex items-center justify-center p-1.5 shrink-0">
              <Image src="/logo.png" alt="" width={22} height={22} />
            </span>
            <span className="font-black text-ink tracking-tight">Admin</span>
            <span className="hidden sm:inline text-[13px] text-muted truncate">{email}</span>
          </div>
          <div className="flex items-center gap-4">
            {busy && (
              <span role="status" className="text-[13px] font-bold text-accent animate-pulse">
                Saving…
              </span>
            )}
            <Link href="/app" className="text-[14px] font-bold text-navy hover:underline">
              Web app
            </Link>
            <SignOutButton />
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto" aria-label="Admin sections">
          {(
            [
              ["requests", `Requests${counts.newRequests ? ` (${counts.newRequests})` : ""}`],
              ["accounts", `Accounts${counts.pending ? ` (${counts.pending} pending)` : ""}`],
              ["invites", "Invites"],
              ["activity", "Activity"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              aria-current={tab === key ? "page" : undefined}
              className={`px-4 py-3 text-[14px] font-bold border-b-2 whitespace-nowrap ${
                tab === key ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-danger/10 text-danger px-4 py-3 text-[14px] font-semibold flex justify-between gap-4">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="underline">
              Dismiss
            </button>
          </p>
        )}
        {newInvite && <InviteResult invite={newInvite} onClose={() => setNewInvite(null)} />}
        {!data ? (
          <p className="text-muted">Loading…</p>
        ) : tab === "requests" ? (
          <Requests data={data} busy={busy} act={act} createInvite={createInvite} />
        ) : tab === "accounts" ? (
          <Accounts data={data} busy={busy} act={act} />
        ) : tab === "invites" ? (
          <Invites data={data} busy={busy} act={act} createInvite={createInvite} />
        ) : (
          <Activity events={data.events} />
        )}
      </main>
    </div>
  );
}

type Act = (key: string, url: string, body: Record<string, unknown>, confirmText?: string) => Promise<unknown>;
type CreateInvite = (opts: { email?: string; note?: string; days?: number; requestId?: string; phone?: string; name?: string }) => Promise<void>;

function Requests({ data, busy, act, createInvite }: { data: Overview; busy: string | null; act: Act; createInvite: CreateInvite }) {
  const [show, setShow] = useState<"open" | "all">("open");
  const rows = data.requests.filter((r) => show === "all" || r.status === "new" || r.status === "contacted");
  return (
    <section>
      <div className="flex items-center justify-between mb-4 gap-3">
        <h2 className="text-xl font-black text-ink">Access requests</h2>
        <select value={show} onChange={(e) => setShow(e.target.value as "open" | "all")} className="rounded-lg border border-border px-3 py-1.5 text-[14px] bg-white">
          <option value="open">Open</option>
          <option value="all">All</option>
        </select>
      </div>
      {rows.length === 0 && <p className="text-muted text-[15px]">No requests here.</p>}
      <div className="grid gap-3">
        {rows.map((r) => {
          const phone = !isEmail(r.contact) ? waNumber(r.contact) : null;
          return (
            <article key={r.id} className="bg-card border border-border rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-black text-ink text-[16px]">
                    {r.name} · <span className="font-bold">{r.business_name}</span>
                    {r.business_type && <span className="text-muted font-semibold"> ({r.business_type})</span>}
                  </h3>
                  <p className="text-[13px] text-muted mt-0.5">
                    {fmt(r.created_at)} · wants <strong className="text-ink">{r.wants === "both" ? "Android + web" : r.wants}</strong> ·{" "}
                    {isEmail(r.contact) ? (
                      <a className="text-navy font-semibold hover:underline" href={`mailto:${r.contact}`}>{r.contact}</a>
                    ) : phone ? (
                      <a className="text-navy font-semibold hover:underline" href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer">{r.contact}</a>
                    ) : (
                      r.contact
                    )}
                  </p>
                </div>
                <Badge value={r.status} />
              </div>
              <p className="text-[14px] text-ink mt-3 whitespace-pre-wrap break-words">{r.reason}</p>
              <div className="flex flex-wrap gap-2 mt-4">
                {r.wants !== "android" && r.status !== "rejected" && (
                  <button
                    type="button"
                    className={btnPrimary}
                    disabled={busy !== null}
                    onClick={() =>
                      createInvite({
                        requestId: r.id,
                        email: isEmail(r.contact) ? r.contact.toLowerCase() : undefined,
                        phone: phone ?? undefined,
                        name: r.name,
                        note: `${r.name} · ${r.business_name}`,
                      })
                    }
                  >
                    Create web invite
                  </button>
                )}
                {r.status === "new" && (
                  <button type="button" className={btnGhost} disabled={busy !== null} onClick={() => act(r.id, "/api/admin/request", { requestId: r.id, status: "contacted" })}>
                    Mark contacted
                  </button>
                )}
                {r.status !== "approved" && (
                  <button type="button" className={btnGhost} disabled={busy !== null} onClick={() => act(r.id, "/api/admin/request", { requestId: r.id, status: "approved" })}>
                    Mark approved (sent app)
                  </button>
                )}
                {r.status !== "rejected" && (
                  <button type="button" className={btnDanger} disabled={busy !== null} onClick={() => act(r.id, "/api/admin/request", { requestId: r.id, status: "rejected" })}>
                    Decline
                  </button>
                )}
                <button
                  type="button"
                  className={btnDanger}
                  disabled={busy !== null}
                  onClick={() => act(r.id, "/api/admin/request", { requestId: r.id, status: "deleted" }, `Delete ${r.name}'s request and their details permanently? This can't be undone.`)}
                >
                  Delete
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Accounts({ data, busy, act }: { data: Overview; busy: string | null; act: Act }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "approved" | "pending" | "blocked">("all");
  const rows = data.accounts.filter((a) => {
    const text = `${a.email} ${a.full_name ?? ""} ${a.business_name ?? ""}`.toLowerCase();
    if (q && !text.includes(q.toLowerCase())) return false;
    if (filter === "blocked") return a.effective_status === "rejected" || a.effective_status === "revoked";
    return filter === "all" || a.effective_status === filter;
  });
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
        <h2 className="text-xl font-black text-ink">Accounts</h2>
        <div className="flex gap-2 flex-wrap">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, business"
            aria-label="Search accounts"
            className="rounded-lg border border-border px-3 py-1.5 text-[14px] bg-white w-56"
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter by web access" className="rounded-lg border border-border px-3 py-1.5 text-[14px] bg-white">
            <option value="all">All</option>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="blocked">Declined / revoked</option>
          </select>
        </div>
      </div>
      <p className="text-[13px] text-muted mb-4">
        Web access only. The phone app is not affected by anything on this page. Staff of an approved owner are approved
        automatically unless you decline or revoke them individually.
      </p>
      <div className="grid gap-3">
        {rows.map((a) => {
          const inherited = a.effective_status === "approved" && a.own_status !== "approved";
          const self = a.user_id === data.me;
          return (
            <article key={a.user_id} className="bg-card border border-border rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-black text-ink text-[16px] break-words">
                    {a.full_name || a.email}
                    {a.is_admin && <span className="ml-2 text-[11px] font-black uppercase text-accent">Admin</span>}
                  </h3>
                  <p className="text-[13px] text-muted break-all">{a.email}{a.phone ? ` · ${a.phone}` : ""}</p>
                  <p className="text-[13px] text-muted">
                    {a.business_name ? `${a.business_name} · ${a.role}` : "No business yet"}
                    {!a.email_confirmed && " · email not confirmed"}
                  </p>
                </div>
                <div className="text-right">
                  <Badge value={a.effective_status} label={inherited ? "approved via owner" : undefined} />
                </div>
              </div>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 mt-3 text-[13px]">
                <Info label="Account created" value={fmt(a.created_at)} />
                <Info label={a.effective_status === "revoked" ? "Revoked" : "Approved"} value={fmt(a.effective_status === "revoked" ? a.revoked_at : a.approved_at)} />
                <Info label="Last sign-in (any app)" value={fmt(a.last_sign_in_at)} />
                <Info label="Last web visit" value={fmt(a.last_seen_at)} />
              </dl>
              {!self && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {a.effective_status !== "approved" || inherited ? (
                    <button type="button" className={btnPrimary} disabled={busy !== null} onClick={() => act(a.user_id, "/api/admin/access", { userId: a.user_id, status: "approved" })}>
                      {a.effective_status === "revoked" || a.effective_status === "rejected" ? "Restore access" : "Approve"}
                    </button>
                  ) : null}
                  {a.effective_status === "pending" && (
                    <button type="button" className={btnDanger} disabled={busy !== null} onClick={() => act(a.user_id, "/api/admin/access", { userId: a.user_id, status: "rejected" })}>
                      Decline
                    </button>
                  )}
                  {a.effective_status === "approved" && (
                    <button
                      type="button"
                      className={btnDanger}
                      disabled={busy !== null}
                      onClick={() =>
                        act(
                          a.user_id,
                          "/api/admin/access",
                          { userId: a.user_id, status: "revoked" },
                          `Revoke web access for ${a.email}? They are blocked on their next request, and records saved in their browser are deleted when it next connects. Their phone app keeps working.`,
                        )
                      }
                    >
                      Revoke web access
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {rows.length === 0 && <p className="text-muted">No accounts match.</p>}
      </div>
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted text-[11px] font-bold uppercase tracking-wide">{label}</dt>
      <dd className="text-ink font-semibold">{value}</dd>
    </div>
  );
}

function Invites({ data, busy, act, createInvite }: { data: Overview; busy: string | null; act: Act; createInvite: CreateInvite }) {
  return (
    <section>
      <h2 className="text-xl font-black text-ink mb-4">Invites</h2>
      <form
        className="bg-card border border-border rounded-2xl p-4 sm:p-5 mb-6 grid sm:grid-cols-[1fr_1fr_110px_auto] gap-3 items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          await createInvite({ email: String(f.get("email") || "") || undefined, note: String(f.get("note") || ""), days: Number(f.get("days")) });
          form.reset();
        }}
      >
        <label className="text-[13px] font-bold text-ink">
          Email (optional)
          <input name="email" type="email" className="mt-1 w-full rounded-lg border border-border px-3 py-2 font-normal" placeholder="Only this email can use it" />
        </label>
        <label className="text-[13px] font-bold text-ink">
          Note
          <input name="note" maxLength={300} className="mt-1 w-full rounded-lg border border-border px-3 py-2 font-normal" placeholder="Who it's for" />
        </label>
        <label className="text-[13px] font-bold text-ink">
          Valid for
          <select name="days" defaultValue="7" className="mt-1 w-full rounded-lg border border-border px-3 py-2 font-normal bg-white">
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <button type="submit" className={`${btnPrimary} py-2.5`} disabled={busy !== null}>
          Create invite
        </button>
      </form>
      <div className="grid gap-3">
        {data.invites.map((i) => (
          <article key={i.id} className="bg-card border border-border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold text-ink break-all">{i.email ?? "Any email"}{i.note ? <span className="text-muted font-semibold"> · {i.note}</span> : null}</p>
              <p className="text-[13px] text-muted">
                Created {fmt(i.created_at)} · {i.state === "used" ? `used ${fmt(i.used_at)} by ${i.used_by_email ?? "deleted account"}` : `expires ${fmt(i.expires_at)}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge value={i.state} />
              {(i.state === "active" || i.state === "expired") && (
                <button
                  type="button"
                  className={btnGhost}
                  disabled={busy !== null}
                  title="Codes are stored hashed and can't be shown again, so this makes a new code and cancels this one."
                  onClick={async () => {
                    if (i.state === "active") await act(i.id, "/api/admin/invite-cancel", { inviteId: i.id });
                    await createInvite({ email: i.email ?? undefined, note: i.note ?? undefined, requestId: i.request_id ?? undefined });
                  }}
                >
                  Resend (new code)
                </button>
              )}
              {i.state === "active" && (
                <button type="button" className={btnDanger} disabled={busy !== null} onClick={() => act(i.id, "/api/admin/invite-cancel", { inviteId: i.id }, "Cancel this invite? Its code stops working.")}>
                  Cancel
                </button>
              )}
            </div>
          </article>
        ))}
        {data.invites.length === 0 && <p className="text-muted">No invites yet.</p>}
      </div>
    </section>
  );
}

function InviteResult({ invite, onClose }: { invite: NewInvite; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = `Hi${invite.name ? ` ${invite.name}` : ""}, here is your invite to the Record Am web app. Open this link and create your account (or sign in with your phone-app account and enter the code): ${invite.link}\n\nInvite code: ${invite.code}\n\n— ${OWNER_NAME}`;
  return (
    <div role="dialog" aria-label="New invite" className="mb-6 bg-dark text-white rounded-2xl p-5">
      <div className="flex justify-between gap-4">
        <h2 className="font-black text-lg">Invite created</h2>
        <button type="button" onClick={onClose} className="text-white/70 hover:text-white text-[14px] font-bold">
          Close
        </button>
      </div>
      <p className="text-[13px] text-white/70 mt-1">Send it now. For safety the code is shown only once.</p>
      <p className="font-mono text-[20px] tracking-wider mt-3 select-all">{invite.code}</p>
      <p className="font-mono text-[13px] break-all text-white/80 select-all">{invite.link}</p>
      <div className="flex flex-wrap gap-2 mt-4">
        <button
          type="button"
          className="px-3 py-2 rounded-lg bg-white text-dark text-[13px] font-bold"
          onClick={async () => {
            await navigator.clipboard.writeText(message);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy message"}
        </button>
        <a
          className="px-3 py-2 rounded-lg bg-[#25D366] text-white text-[13px] font-bold"
          href={`https://wa.me/${invite.phone ?? ""}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Send on WhatsApp
        </a>
        <a
          className="px-3 py-2 rounded-lg bg-white/15 text-white text-[13px] font-bold"
          href={`mailto:${invite.email ?? ""}?subject=${encodeURIComponent("Your Record Am invite")}&body=${encodeURIComponent(message)}`}
        >
          Send by email
        </a>
      </div>
    </div>
  );
}

const ACTION_LABELS: Record<string, string> = {
  "set_access:approved": "Approved web access",
  "set_access:rejected": "Declined web access",
  "set_access:revoked": "Revoked web access",
  "set_access:pending": "Set web access to pending",
  "request:new": "Reopened a request",
  "request:contacted": "Marked a request contacted",
  "request:approved": "Marked a request approved",
  "request:rejected": "Declined a request",
  "request:deleted": "Deleted a request",
  "invite:create": "Created an invite",
  "invite:cancel": "Cancelled an invite",
  "invite:redeem": "Used an invite",
};

function Activity({ events }: { events: Event[] }) {
  return (
    <section>
      <h2 className="text-xl font-black text-ink mb-4">Activity</h2>
      <ol className="bg-card border border-border rounded-2xl divide-y divide-border">
        {events.map((e) => (
          <li key={e.id} className="px-4 py-3 text-[14px] flex flex-wrap justify-between gap-2">
            <span className="text-ink">
              <strong>{ACTION_LABELS[e.action] ?? e.action}</strong>
              {e.user_email ? ` · ${e.user_email}` : ""}
              {e.detail ? <span className="text-muted"> · {e.detail}</span> : null}
            </span>
            <span className="text-muted text-[13px]">
              {e.actor_email ?? "—"} · {fmt(e.created_at)}
            </span>
          </li>
        ))}
        {events.length === 0 && <li className="px-4 py-3 text-muted">Nothing yet.</li>}
      </ol>
    </section>
  );
}
