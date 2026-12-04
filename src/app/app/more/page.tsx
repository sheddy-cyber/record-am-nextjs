"use client";

import Link from "next/link";
import Icon, { type IconName } from "@/components/ra/Icon";
import SignOutButton from "@/components/auth/SignOutButton";
import { PageHeader } from "@/components/app/Page";
import { initials, useAppSession } from "@/components/app/AppSession";
import ThemeSwitch from "@/components/app/ThemeSwitch";
import { InstallButton } from "@/components/app/Install";
import { outboxCounts } from "@/components/app/SyncStatus";
import { useOutbox } from "@/lib/data/outbox";
import { useBusiness } from "@/components/app/Business";

function SuppliersRow() {
  const { includeCosts } = useBusiness();
  if (!includeCosts) return null;
  return (
    <>
      <Row href="/app/suppliers" icon="truck" label="Suppliers" subtitle="Who you buy from and what you owe" />
      <Row href="/app/purchases" icon="box" label="Goods bought" subtitle="What you bought into stock and what it cost" />
    </>
  );
}

function BalanceRow() {
  const { includeCosts, role } = useBusiness();
  return (
    <>
      {role === "owner" && <Row href="/app/analytics" icon="bar-chart" label="Analytics" subtitle="Trends, profit and best sellers" />}
      <Row href="/app/stock/history" icon="clock" label="Stock history" subtitle="Every stock movement: sales, restocks, changes and damage" />
      <Row href="/app/balance" icon="sliders" label="Daily balance" subtitle={includeCosts ? "Cash reconciliation, profit and day close" : "End of day register and sales reconciliation"} />
    </>
  );
}

function BusinessRows() {
  const { role, branches, branch, business } = useBusiness();
  const manager = role === "owner" || role === "manager";
  return (
    <>
      <Row href="/app/profile" icon="users" label="My profile" subtitle="Your details and password" />
      {role === "owner" && (
        <Row href="/app/branches" icon="home" label="Branches" subtitle={`${branches.length} ${branches.length === 1 ? "branch" : "branches"} · working in ${branch.name}`} />
      )}
      {manager && <Row href="/app/team" icon="users" label="Team" subtitle="Roles, staff IDs and branches" />}
      {manager && <Row href="/app/settings" icon="sliders" label="Business settings" subtitle={business.name} />}
    </>
  );
}

function SyncRow() {
  const { waiting, failed } = outboxCounts(useOutbox().items);
  const subtitle = failed
    ? `${failed} need${failed === 1 ? "s" : ""} attention${waiting ? ` · ${waiting} waiting` : ""}`
    : waiting
      ? `${waiting} waiting to sync`
      : "Everything is synced";
  return <Row href="/app/sync" icon="refresh-cw" label="Sync" subtitle={subtitle} />;
}

function Row({ href, icon, label, subtitle, external }: { href: string; icon: IconName; label: string; subtitle: string; external?: boolean }) {
  const inner = (
    <>
      <span className="w-10 h-10 rounded-[12px] bg-ra-paper-deep text-ra-ink inline-flex items-center justify-center shrink-0">
        <Icon name={icon} size={21} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15.5px] font-medium">{label}</span>
        <span className="block text-[13px] text-ra-stone truncate">{subtitle}</span>
      </span>
      <Icon name="chevron-right" size={18} className="text-ra-pebble" />
    </>
  );
  const cls = "flex items-center gap-3 px-4 py-3 hover:bg-ra-wash transition-colors";
  return external ? (
    <a href={href} className={cls}>
      {inner}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[13px] font-medium text-ra-stone mb-2 ml-1">{title}</h2>
      <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden divide-y divide-ra-line-soft">{children}</div>
    </section>
  );
}

export default function MorePage() {
  const { session } = useAppSession();
  return (
    <>
      <PageHeader title="More" />
      <div className="flex flex-col gap-6 max-w-[640px]">
        <div className="flex items-center gap-3 rounded-[18px] bg-ra-paper-deep p-4">
          <span className="w-12 h-12 rounded-full bg-ra-brand-tint text-ra-brand-text text-[16px] font-semibold inline-flex items-center justify-center">
            {initials(session)}
          </span>
          <div className="min-w-0">
            <p className="text-[17px] font-semibold tracking-[-0.2px] truncate">{session.fullName || "Your account"}</p>
            <p className="text-[13.5px] text-ra-stone truncate">{session.email}</p>
          </div>
        </div>

        <Group title="Operations">
          <Row href="/app/debts" icon="credit-card" label="Customer debts" subtitle="Track customer balances and repayments" />
          <Row href="/app/expenses" icon="minus-circle" label="Expenses" subtitle="Rent, transport, salaries and more" />
          <SyncRow />
        </Group>

        <Group title="Reports">
          <BalanceRow />
        </Group>

        <Group title="People">
          <Row href="/app/customers" icon="users" label="Customers" subtitle="Contacts, purchases and balances" />
          <SuppliersRow />
        </Group>

        <Group title="Business">
          <BusinessRows />
        </Group>

        <section>
          <h2 className="text-[13px] font-medium text-ra-stone mb-2 ml-1">Appearance</h2>
          <div className="rounded-[18px] bg-ra-card border border-ra-line p-3">
            <ThemeSwitch large />
          </div>
        </section>

        <section className="flex flex-col gap-2.5">
          <InstallButton />
        </section>

        {session.isAdmin && (
          <Group title="Admin">
            <Row href="/admin" icon="shield" label="Web access" subtitle="Requests, accounts and invites" external />
          </Group>
        )}

        <div className="rounded-[18px] bg-ra-card border border-ra-line">
          <SignOutButton
            showIcon
            className="w-full flex items-center gap-3 px-4 py-3.5 text-[15.5px] font-medium text-ra-red-text hover:bg-ra-wash rounded-[18px] disabled:opacity-50"
          />
        </div>
        <p className="text-center text-[12px] text-ra-pebble">Record Am web · PYTHRON Labs</p>
      </div>
    </>
  );
}
