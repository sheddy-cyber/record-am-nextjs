"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { useQueryParam } from "@/components/app/People";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Badge, Button, ButtonLink, Field, Notice, TextInput } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { buildMemberRemove, buildMemberSave, buildOwnershipTransfer, submitBatch } from "@/lib/data/save";
import { emptyStats, fetchAllBranches, fetchTeam, fetchTeamStats, initialsOf, type TeamMember } from "@/lib/data/team";
import { useLoader } from "@/lib/data/useLoader";
import { ROLE_LABEL, ROLE_OPTIONS } from "@/lib/shared/constants";

/** The phone's team member screen: details, branch, role, and less common actions. */
export default function TeamMemberPage() {
  const b = useBusiness();
  const id = useQueryParam("id");
  const canManage = b.role === "owner" || b.role === "manager";
  const team = useLoader(canManage ? `team:${b.business.id}` : null, () => fetchTeam(b.business.id));
  const member = team.data?.find((m) => m.id === id);

  const header = (
    <div className="flex items-center gap-3 mb-6">
      <Link href="/app/team" aria-label="Back to team" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
        <Icon name="arrow-left" size={22} />
      </Link>
      <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px] truncate">{member?.full_name ?? "Team member"}</h1>
    </div>
  );
  if (!canManage)
    return (
      <>
        {header}
        <Notice tone="info">Only owners and managers can change the team.</Notice>
      </>
    );
  if (id === undefined || (!team.data && !team.error))
    return (
      <>
        {header}
        <p className="text-[14px] text-ra-stone">Loading…</p>
      </>
    );
  if (!member || member.role === "owner")
    return (
      <>
        {header}
        <div className="max-w-[480px]">
          <Notice tone="warning">{member ? "The owner's details are changed on the owner's own profile." : "This person is no longer on the team."}</Notice>
          <ButtonLink href="/app/team" variant="secondary" className="mt-4">
            Back to team
          </ButtonLink>
        </div>
      </>
    );
  return (
    <>
      {header}
      <MemberForm key={member.id} member={member} />
    </>
  );
}

function MemberForm({ member }: { member: TeamMember }) {
  const b = useBusiness();
  const router = useRouter();
  const branches = useLoader(`branches-all:${b.business.id}`, () => fetchAllBranches(b.business.id));
  const stats = useLoader(`team-stats:${b.business.id}:all-branches:all`, () => fetchTeamStats(b.business.id, "all"));
  const s = stats.data?.stats[member.user_id] ?? emptyStats();
  const [name, setName] = useState(member.full_name === "Unnamed staff" ? "" : member.full_name);
  const [phone, setPhone] = useState(member.phone);
  const [role, setRole] = useState(member.role as "manager" | "cashier" | "auditor");
  const [branchId, setBranchId] = useState(member.branch_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"remove" | "transfer" | null>(null);
  const isOwner = b.role === "owner";
  const isSelf = member.user_id === b.userId;
  const open = (branches.data ?? []).filter((x) => x.is_active !== false);
  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError("Enter this person's full name.");
    setBusy(true);
    try {
      await submitBatch(
        buildMemberSave({
          businessId: b.business.id,
          memberId: member.id,
          userId: member.user_id,
          fullName: name,
          phone,
          role: role !== member.role ? role : undefined,
          branchId: branchId && branchId !== (member.branch_id ?? "") ? branchId : undefined,
        }),
        ctx,
      );
      if (isSelf) await b.reloadContext();
      router.push("/app/team");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The changes couldn't be saved. Try again."));
      setBusy(false);
    }
  };

  const act = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await submitBatch(confirm === "remove" ? buildMemberRemove(member.id, member.full_name) : buildOwnershipTransfer(b.business.id, member.user_id, member.full_name), ctx);
      if (confirm === "transfer") await b.reloadContext();
      router.push("/app/team");
    } catch (err) {
      setError(dbMessage(err as { message?: string }, confirm === "remove" ? "They couldn't be removed. Try again." : "Ownership couldn't be transferred. Try again."));
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <div className="max-w-[720px] flex flex-col gap-5">
      <div className="rounded-[22px] bg-ra-paper-deep p-5 flex items-center gap-4">
        <span className="w-14 h-14 rounded-full bg-ra-brand-tint text-ra-brand-text text-[18px] font-semibold inline-flex items-center justify-center shrink-0">{initialsOf(name || member.full_name)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[18px] font-semibold truncate">{name || member.full_name}</p>
          <p className="text-[14px] text-ra-stone">
            <Badge tone="brand">{ROLE_LABEL[role] ?? role}</Badge> {member.staff_id ? <span className="ml-1">{member.staff_id}</span> : null}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: "Sold", value: naira(s.salesWorth), sub: `${s.salesCount} ${s.salesCount === 1 ? "sale" : "sales"}` },
          { label: "Restocked", value: naira(s.purchasesWorth), sub: `${s.purchasesCount} ${s.purchasesCount === 1 ? "entry" : "entries"}` },
          { label: "Collected", value: naira(s.paidAmount), sub: `${naira(s.owedAmount)} on credit` },
          { label: "Expenses", value: naira(s.expensesAmount), sub: `${s.expensesCount} logged` },
        ].map((f) => (
          <div key={f.label} className="rounded-[14px] bg-ra-card border border-ra-line px-3 py-2.5">
            <p className="text-[12px] text-ra-stone">{f.label}</p>
            <p className="text-[16px] font-semibold ra-num truncate">{f.value}</p>
            <p className="text-[12px] text-ra-stone truncate">{f.sub}</p>
          </div>
        ))}
      </div>

      <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field id="mn" label="Full name" required className="mb-0">
            <TextInput id="mn" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Adeola Johnson" maxLength={80} />
          </Field>
          <Field id="mp" label="Phone" className="mb-0">
            <TextInput id="mp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0801 234 5678" maxLength={20} />
          </Field>
        </div>
        <dl className="rounded-[14px] bg-ra-paper-deep px-4 py-1 text-[14px]">
          <div className="flex justify-between gap-3 py-2 border-b border-ra-line-soft last:border-0">
            <dt className="text-ra-stone">Sign-in email</dt>
            <dd className="truncate">{member.email || "None"}</dd>
          </div>
          {member.staff_id && (
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-ra-stone">Staff ID</dt>
              <dd className="font-mono">{member.staff_id}</dd>
            </div>
          )}
        </dl>
      </section>

      <section>
        <h2 className="text-[16px] font-semibold mb-2.5">Works at</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Branch">
          {open.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={branchId === x.id}
              onClick={() => setBranchId(x.id)}
              className={`h-9 px-3.5 rounded-full text-[13.5px] font-medium border ${branchId === x.id ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "border-ra-line text-ra-graphite hover:bg-ra-wash"}`}
            >
              {x.name}
              {x.is_main ? " (main)" : ""}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-[16px] font-semibold mb-2.5">Role</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Role">
          {ROLE_OPTIONS.map((o) => (
            <button
              key={o.role}
              type="button"
              role="radio"
              aria-checked={role === o.role}
              onClick={() => setRole(o.role)}
              className={`text-left rounded-[16px] border p-3.5 transition-colors ${role === o.role ? "border-ra-brand bg-ra-brand-tint" : "border-ra-line bg-ra-card hover:bg-ra-wash"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-semibold">{o.title}</span>
                <span className="text-[11px] font-semibold uppercase tracking-[0.5px] text-ra-stone">{o.badge}</span>
              </span>
              <span className="block text-[13px] text-ra-graphite mt-1">{o.summary}</span>
              <ul className="mt-2 flex flex-col gap-1">
                {o.permissions.map((p) => (
                  <li key={p.text} className={`flex items-start gap-1.5 text-[12.5px] ${p.allowed ? "text-ra-graphite" : "text-ra-stone line-through decoration-ra-pebble"}`}>
                    <Icon name={p.allowed ? "check" : "x"} size={14} className={`mt-[1px] shrink-0 ${p.allowed ? "text-ra-green-text" : "text-ra-red-text"}`} />
                    {p.text}
                  </li>
                ))}
              </ul>
            </button>
          ))}
        </div>
      </section>

      {error && <Notice tone="danger">{error}</Notice>}
      <Button size="lg" full loading={busy && !confirm} onClick={save}>
        Save changes
      </Button>

      <div className="rounded-[18px] border border-ra-line overflow-hidden">
        {isOwner && !isSelf && (
          <button type="button" onClick={() => setConfirm("transfer")} className="w-full flex items-center gap-3 px-4 py-3.5 text-left text-[15px] hover:bg-ra-wash border-b border-ra-line-soft last:border-0">
            <Icon name="users" size={19} /> Make {member.full_name} the owner
          </button>
        )}
        <button type="button" onClick={() => setConfirm("remove")} className="w-full flex items-center gap-3 px-4 py-3.5 text-left text-[15px] text-ra-red-text hover:bg-ra-wash">
          <Icon name="trash" size={19} /> Remove from team
        </button>
      </div>

      {confirm && (
        <Sheet title={confirm === "remove" ? `Remove ${member.full_name}?` : `Make ${member.full_name} the owner?`} onClose={() => setConfirm(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {confirm === "remove"
              ? `They will lose access to ${b.business.name} straight away. Their past records stay.`
              : "You will become a manager and lose owner-only settings, including deleting the business. Only the new owner can give ownership back."}
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant="danger" full loading={busy} onClick={act}>
              {confirm === "remove" ? "Remove" : "Transfer ownership"}
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
