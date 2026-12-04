"use client";

import Link from "next/link";
import { useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Badge, Button, Notice } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { emptyStats, fetchTeam, fetchTeamStats, initialsOf, type StaffPeriod } from "@/lib/data/team";
import { useLoader } from "@/lib/data/useLoader";
import { ROLE_LABEL } from "@/lib/shared/constants";

const lastActive = (iso?: string) =>
  iso ? `Active ${new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso))}` : "No activity yet";

/** The phone's Team screen: invite staff, see how each person is doing, manage roles and branches. */
export default function TeamPage() {
  const b = useBusiness();
  const canManage = b.role === "owner" || b.role === "manager";
  const [period, setPeriod] = useState<StaffPeriod>("all");
  const team = useLoader(canManage ? `team:${b.business.id}` : null, () => fetchTeam(b.business.id));
  const figures = useLoader(canManage ? `team-stats:${b.business.id}:${b.branch.id}:${period}` : null, () => fetchTeamStats(b.business.id, period, b.branch.id));
  const [copied, setCopied] = useState<"id" | "message" | null>(null);

  if (!canManage)
    return (
      <>
        <PageHeader title="Team" />
        <Notice tone="info">Only owners and managers can invite staff or change roles.</Notice>
      </>
    );

  const members = team.data ?? [];
  const overview = figures.data?.overview;
  const top = overview?.topSellerUserId ? members.find((m) => m.user_id === overview.topSellerUserId) : undefined;
  const invite = `Join ${b.business.name} on Record Am. Open the app, choose "Join a team" and paste this Business ID:\n\n${b.business.id}`;
  const copy = async (what: "id" | "message") => {
    try {
      await navigator.clipboard.writeText(what === "id" ? b.business.id : invite);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* clipboard blocked: the ID is on screen to copy by hand */
    }
  };

  return (
    <>
      <PageHeader title="Team" subtitle={team.data ? `${members.length} ${members.length === 1 ? "person" : "people"}` : "Roles, staff IDs and branches"} />
      {team.error && !team.data && <LoadError message="Couldn't load your team." onRetry={team.reload} />}
      <SavedCopyNote at={team.savedAt} />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6 items-start">
        <div className="min-w-0 flex flex-col gap-5">
          <div className="max-w-[420px]">
            <Segmented
              label="Period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "today", label: "Today" },
                { value: "month", label: "This month" },
                { value: "all", label: "All time" },
              ]}
            />
          </div>
          {overview && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[18px] bg-ra-card border border-ra-line px-4 py-3.5">
                <p className="text-[13px] text-ra-stone">Sales at {b.branch.name}</p>
                <p className="text-[22px] font-semibold ra-num tracking-[-0.4px]">{naira(overview.totalSalesWorth)}</p>
                <p className="text-[12.5px] text-ra-stone">
                  {overview.totalSalesCount} {overview.totalSalesCount === 1 ? "sale" : "sales"}
                </p>
              </div>
              <div className="rounded-[18px] bg-ra-card border border-ra-line px-4 py-3.5">
                <p className="text-[13px] text-ra-stone">Goods bought</p>
                <p className="text-[22px] font-semibold ra-num tracking-[-0.4px]">{naira(overview.totalPurchasesWorth)}</p>
                <p className="text-[12.5px] text-ra-stone">
                  {overview.totalPurchasesCount} {overview.totalPurchasesCount === 1 ? "entry" : "entries"}
                </p>
              </div>
            </div>
          )}
          {top && overview && overview.topSellerWorth > 0 && (
            <p className="text-[14px] text-ra-graphite -mt-2 inline-flex items-center gap-1.5">
              <Icon name="trending-up" size={15} className="text-ra-green-text" /> Top seller: <strong>{top.full_name}</strong> · {naira(overview.topSellerWorth)}
            </p>
          )}

          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {!team.data && !team.error && <li className="px-4 py-6 text-[14px] text-ra-stone">Loading your team…</li>}
            {members.map((m) => {
              const s = figures.data?.stats[m.user_id] ?? emptyStats();
              const manageable = m.role !== "owner";
              const meta = [ROLE_LABEL[m.role] ?? m.role, m.staff_id, m.branch_name].filter(Boolean).join(" · ");
              const body = (
                <>
                  <span className="w-10 h-10 rounded-full bg-ra-brand-tint text-ra-brand-text text-[14px] font-semibold inline-flex items-center justify-center shrink-0">{initialsOf(m.full_name)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-[15px] font-medium truncate">{m.full_name}</span>
                      {m.user_id === b.userId && <Badge tone="neutral">You</Badge>}
                    </span>
                    <span className="block text-[13px] text-ra-stone truncate">{meta}</span>
                    <span className="block text-[12.5px] text-ra-stone truncate">
                      {s.salesCount > 0 ? `Sold ${naira(s.salesWorth)} · ${s.salesCount} ${s.salesCount === 1 ? "sale" : "sales"} · ` : ""}
                      {lastActive(s.lastActiveAt)}
                    </span>
                  </span>
                  {manageable && <Icon name="chevron-right" size={18} className="text-ra-pebble shrink-0" />}
                </>
              );
              return (
                <li key={m.id} className="border-b border-ra-line-soft last:border-0">
                  {manageable ? (
                    <Link href={`/app/team/member?id=${m.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-ra-wash">
                      {body}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 px-4 py-3.5">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <aside className="rounded-[22px] bg-ra-paper-deep p-5 xl:sticky xl:top-6">
          <p className="text-[16px] font-semibold">Invite staff</p>
          <p className="text-[14px] text-ra-graphite mt-1">
            Staff install the Record Am app, choose <strong>Join a team</strong> and paste this Business ID. They join as a cashier at the main branch; change their role here after.
          </p>
          <p className="mt-4 rounded-[12px] bg-ra-card border border-ra-line px-3 py-2.5 font-mono text-[13px] break-all select-all">{b.business.id}</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button size="sm" variant="secondary" icon={copied === "id" ? "check" : "file-text"} onClick={() => copy("id")}>
              {copied === "id" ? "Copied" : "Copy ID"}
            </Button>
            <Button size="sm" variant="secondary" icon={copied === "message" ? "check" : "share"} onClick={() => copy("message")}>
              {copied === "message" ? "Copied" : "Copy invite message"}
            </Button>
          </div>
        </aside>
      </div>
    </>
  );
}
