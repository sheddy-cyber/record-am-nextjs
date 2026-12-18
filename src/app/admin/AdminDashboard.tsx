"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { finishPendingSignOut } from "@/lib/client/clearLocalData";
import SignOutButton from "@/components/auth/SignOutButton";
import { OWNER_NAME } from "@/config/contact";
import BrandMark from "@/components/ra/BrandMark";
import Icon from "@/components/ra/Icon";
import { Badge, ButtonLink, LargeTitle, Notice, buttonClass, inputClass, type BadgeTone } from "@/components/ra/ui";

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

const TONE: Record<string, BadgeTone> = {
  approved: "success",
  active: "success",
  pending: "warning",
  new: "spark",
  contacted: "info",
  rejected: "danger",
  revoked: "danger",
  cancelled: "neutral",
  expired: "neutral",
  used: "info",
};
const LABEL: Record<string, string> = {
  approved: "Approved", active: "Active", pending: "Pending", new: "New", contacted: "Contacted",
  rejected: "Declined", revoked: "Revoked", cancelled: "Cancelled", expired: "Expired", used: "Used",
};

function StatusBadge({ value, label }: { value: string; label?: string }) {
  return <Badge tone={TONE[value] ?? "neutral"}>{label ?? LABEL[value] ?? value}</Badge>;
}

const btnPrimary = buttonClass("primary", "sm");
const btnGhost = buttonClass("secondary", "sm");
const btnDanger = buttonClass("danger-soft", "sm");
const selectClass = "min-h-[38px] rounded-[11px] border border-ra-line bg-ra-card px-3 text-[14px] text-ra-ink outline-none focus:border-ra-ink";

export default function AdminDashboard({ email }: { email: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"requests" | "accounts" | "invites" | "activity">("requests");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newInvite, setNewInvite] = useState<NewInvite | null>(null);

  const load = useCallback(async () => {
    // A sign-out made offline on this device is finished first.
    if ((await finishPendingSignOut()) !== "none") {
      window.location.replace("/login");
      return;
    }
    const res = await api<Overview>("/api/admin/overview");
    if (res.ok) {
      setData(res);
      setError(null);
    } else if (res.code === "mfa_required" || res.status === 401) {
      router.replace("/admin/security");
    } else setError(res.error);
  }, [router]);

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

  const tabs = [
    ["requests", "Requests", counts.newRequests],
    ["accounts", "Accounts", counts.pending],
    ["invites", "Invites", 0],
    ["activity", "Activity", 0],
  ] as const;

  return (
    <div className="min-h-dvh bg-ra-paper">
      <header className="sticky top-0 z-20 bg-ra-paper/90 backdrop-blur border-b border-ra-line">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark size={32} />
            <div className="min-w-0 leading-tight">
              <p className="text-[16px] font-semibold tracking-[-0.2px] text-ra-ink">Admin</p>
              <p className="hidden sm:block text-[12.5px] text-ra-stone truncate">{email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {busy && (
              <span role="status" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ra-brand-text">
                <span className="w-1.5 h-1.5 rounded-full bg-ra-brand animate-pulse" />
                Saving…
              </span>
            )}
            <ButtonLink href="/app" variant="ghost" size="sm" icon="home">
              <span className="hidden sm:inline">Open app</span>
            </ButtonLink>
            <SignOutButton className={buttonClass("secondary", "sm")} />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-16">
        <LargeTitle className="mb-5">Web access</LargeTitle>
        <div role="tablist" aria-label="Admin sections" className="flex gap-1 p-1 rounded-[14px] bg-ra-paper-deep overflow-x-auto mb-6">
          {tabs.map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`flex-1 min-w-fit inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-[11px] text-[14px] font-medium whitespace-nowrap transition-colors ${
                tab === key ? "bg-ra-card text-ra-ink shadow-[0_1px_2px_rgba(0,18,25,0.08)]" : "text-ra-graphite hover:text-ra-ink"
              }`}
            >
              {label}
              {count > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-ra-spark text-[#001219] text-[11.5px] font-semibold inline-flex items-center justify-center ra-num">
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
        {error && (
          <Notice tone="danger" className="mb-5">
            <div className="flex justify-between gap-4">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="font-semibold underline shrink-0">
                Dismiss
              </button>
            </div>
          </Notice>
        )}
        {newInvite && <InviteResult invite={newInvite} onClose={() => setNewInvite(null)} />}
        {!data ? (
          <p className="text-ra-stone text-[15px]">Loading…</p>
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
        <h2 className="text-[20px] font-semibold tracking-[-0.3px] text-ra-ink">Access requests</h2>
        <select value={show} onChange={(e) => setShow(e.target.value as "open" | "all")} className={selectClass}>
          <option value="open">Open</option>
          <option value="all">All</option>
        </select>
      </div>
      {rows.length === 0 && <p className="text-ra-stone text-[15px]">No requests here.</p>}
      <div className="grid grid-cols-1 gap-3">
        {rows.map((r) => {
          const phone = !isEmail(r.contact) ? waNumber(r.contact) : null;
          return (
            <article key={r.id} className="bg-ra-card border border-ra-line rounded-[18px] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-ra-ink text-[17px] tracking-[-0.2px]">
                    {r.name} · <span>{r.business_name}</span>
                    {r.business_type && <span className="text-ra-stone font-normal"> ({r.business_type})</span>}
                  </h3>
                  <p className="text-[13px] text-ra-stone mt-0.5">
                    {fmt(r.created_at)} · wants <strong className="font-medium text-ra-ink">{r.wants === "both" ? "Android + web" : r.wants}</strong> ·{" "}
                    {isEmail(r.contact) ? (
                      <a className="text-ra-brand-text font-medium hover:opacity-70" href={`mailto:${r.contact}`}>{r.contact}</a>
                    ) : phone ? (
                      <a className="text-ra-brand-text font-medium hover:opacity-70" href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer">{r.contact}</a>
                    ) : (
                      r.contact
                    )}
                  </p>
                </div>
                <StatusBadge value={r.status} />
              </div>
              <p className="text-[15px] leading-[21px] text-ra-graphite mt-3 whitespace-pre-wrap break-words">{r.reason}</p>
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
        <h2 className="text-[20px] font-semibold tracking-[-0.3px] text-ra-ink">Accounts</h2>
        <div className="flex gap-2 flex-wrap">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, business"
            aria-label="Search accounts"
            className={`${selectClass} w-60`}
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter by web access" className={selectClass}>
            <option value="all">All</option>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="blocked">Declined / revoked</option>
          </select>
        </div>
      </div>
      <p className="text-[13px] text-ra-stone mb-4">
        Web access only. The phone app is not affected by anything on this page. Staff of an approved owner are approved
        automatically unless you decline or revoke them individually.
      </p>
      <div className="grid grid-cols-1 gap-3">
        {rows.map((a) => {
          const inherited = a.effective_status === "approved" && a.own_status !== "approved";
          const self = a.user_id === data.me;
          return (
            <article key={a.user_id} className="bg-ra-card border border-ra-line rounded-[18px] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold text-ra-ink text-[17px] tracking-[-0.2px] break-words">
                    {a.full_name || a.email}
                    {a.is_admin && <span className="ml-2 align-middle"><Badge tone="brand">Admin</Badge></span>}
                  </h3>
                  <p className="text-[13px] text-ra-stone break-all">{a.email}{a.phone ? ` · ${a.phone}` : ""}</p>
                  <p className="text-[13px] text-ra-stone">
                    {a.business_name ? `${a.business_name} · ${a.role}` : "No business yet"}
                    {!a.email_confirmed && " · email not confirmed"}
                  </p>
                </div>
                <div className="text-right">
                  <StatusBadge value={a.effective_status} label={inherited ? "approved via owner" : undefined} />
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
        {rows.length === 0 && <p className="text-ra-stone">No accounts match.</p>}
      </div>
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ra-stone text-[11.5px] font-medium uppercase tracking-[0.6px]">{label}</dt>
      <dd className="text-ra-ink font-medium ra-num mt-0.5">{value}</dd>
    </div>
  );
}

function Invites({ data, busy, act, createInvite }: { data: Overview; busy: string | null; act: Act; createInvite: CreateInvite }) {
  return (
    <section>
      <h2 className="text-[20px] font-semibold tracking-[-0.3px] text-ra-ink mb-4">Invites</h2>
      <form
        className="bg-ra-card border border-ra-line rounded-[18px] p-4 sm:p-5 mb-6 grid grid-cols-1 sm:grid-cols-[1fr_1fr_130px_auto] gap-3 items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          await createInvite({ email: String(f.get("email") || "") || undefined, note: String(f.get("note") || ""), days: Number(f.get("days")) });
          form.reset();
        }}
      >
        <label className="text-[13.5px] font-medium text-ra-graphite">
          Email (optional)
          <input name="email" type="email" className={`${inputClass} mt-[7px]`} placeholder="Only this email can use it" />
        </label>
        <label className="text-[13.5px] font-medium text-ra-graphite">
          Note
          <input name="note" maxLength={300} className={`${inputClass} mt-[7px]`} placeholder="Who it's for" />
        </label>
        <label className="text-[13.5px] font-medium text-ra-graphite">
          Valid for
          <select name="days" defaultValue="7" className={`${inputClass} mt-[7px]`}>
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <button type="submit" className={buttonClass("primary", "md")} disabled={busy !== null}>
          Create invite
        </button>
      </form>
      <div className="grid grid-cols-1 gap-3">
        {data.invites.map((i) => (
          <article key={i.id} className="bg-ra-card border border-ra-line rounded-[18px] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-ra-ink break-all">{i.email ?? "Any email"}{i.note ? <span className="text-ra-stone font-normal"> · {i.note}</span> : null}</p>
              <p className="text-[13px] text-ra-stone">
                Created {fmt(i.created_at)} · {i.state === "used" ? `used ${fmt(i.used_at)} by ${i.used_by_email ?? "deleted account"}` : `expires ${fmt(i.expires_at)}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge value={i.state} />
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
        {data.invites.length === 0 && <p className="text-ra-stone">No invites yet.</p>}
      </div>
    </section>
  );
}

function InviteResult({ invite, onClose }: { invite: NewInvite; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = `Hi${invite.name ? ` ${invite.name}` : ""}, here is your invite to the Record Am web app. Open this link and create your account (or sign in with your phone-app account and enter the code): ${invite.link}\n\nInvite code: ${invite.code}\n\n— ${OWNER_NAME}`;
  return (
    <div role="dialog" aria-label="New invite" className="mb-6 bg-ra-hero text-white rounded-[22px] p-5 sm:p-6">
      <div className="flex justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.3px]">Invite created</h2>
          <p className="text-[13.5px] text-white/70 mt-1">Send it now. For safety the code is shown only once.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 inline-flex items-center justify-center rounded-[10px] text-white/70 hover:text-white hover:bg-white/10">
          <Icon name="x" size={20} />
        </button>
      </div>
      <p className="font-mono text-[22px] tracking-wider mt-4 select-all ra-num">{invite.code}</p>
      <p className="font-mono text-[12.5px] break-all text-white/70 select-all mt-1">{invite.link}</p>
      <div className="flex flex-wrap gap-2 mt-5">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 min-h-[38px] px-[14px] rounded-[11px] bg-white text-[#001219] text-[14px] font-semibold active:scale-[0.97] transition-transform"
          onClick={async () => {
            await navigator.clipboard.writeText(message);
            setCopied(true);
          }}
        >
          <Icon name={copied ? "check" : "copy"} size={16} />
          {copied ? "Copied" : "Copy message"}
        </button>
        <a
          className="inline-flex items-center gap-1.5 min-h-[38px] px-[14px] rounded-[11px] bg-white/12 border border-white/15 text-white text-[14px] font-semibold"
          href={`https://wa.me/${invite.phone ?? ""}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="phone" size={16} />
          WhatsApp
        </a>
        <a
          className="inline-flex items-center gap-1.5 min-h-[38px] px-[14px] rounded-[11px] bg-white/12 border border-white/15 text-white text-[14px] font-semibold"
          href={`mailto:${invite.email ?? ""}?subject=${encodeURIComponent("Your Record Am invite")}&body=${encodeURIComponent(message)}`}
        >
          <Icon name="mail" size={16} />
          Email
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
      <h2 className="text-[20px] font-semibold tracking-[-0.3px] text-ra-ink mb-4">Activity</h2>
      <ol className="bg-ra-card border border-ra-line rounded-[18px] divide-y divide-ra-line">
        {events.map((e) => (
          <li key={e.id} className="px-4 py-3.5 text-[14.5px] flex flex-wrap justify-between gap-2">
            <span className="text-ra-ink">
              <strong className="font-semibold">{ACTION_LABELS[e.action] ?? e.action}</strong>
              {e.user_email ? ` · ${e.user_email}` : ""}
              {e.detail ? <span className="text-ra-stone"> · {e.detail}</span> : null}
            </span>
            <span className="text-ra-stone text-[13px]">
              {e.actor_email ?? "—"} · {fmt(e.created_at)}
            </span>
          </li>
        ))}
        {events.length === 0 && <li className="px-4 py-3 text-ra-stone">Nothing yet.</li>}
      </ol>
    </section>
  );
}
