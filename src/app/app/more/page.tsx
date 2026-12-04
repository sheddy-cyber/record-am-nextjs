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
import { Badge } from "@/components/ra/ui";
import { ROLE_LABEL } from "@/lib/shared/constants";

type Item = { href: string; icon: IconName; label: string; subtitle: string; external?: boolean; tone?: "danger" | "warning" };
type Section = { title: string; icon: IconName; items: Item[] };

/**
 * Everything that isn't in the sidebar or tab bar, laid out for a wide
 * screen: who you are and the app's own controls along the top, then the
 * screens grouped by what they're for, flowing into columns.
 */
export default function MorePage() {
  const { session } = useAppSession();
  const b = useBusiness();
  const { waiting, failed } = outboxCounts(useOutbox().items);
  const owner = b.role === "owner";
  const manager = owner || b.role === "manager";

  const sections: Section[] = [
    {
      title: "Money",
      icon: "cash",
      items: [
        { href: "/app/balance", icon: "sliders", label: "Daily balance", subtitle: b.includeCosts ? "Cash reconciliation, profit and day close" : "End of day register and sales reconciliation" },
        { href: "/app/debts", icon: "credit-card", label: "Customer debts", subtitle: "Track customer balances and repayments" },
        { href: "/app/expenses", icon: "minus-circle", label: "Expenses", subtitle: "Rent, transport, salaries and more" },
      ],
    },
    {
      title: "Stock",
      icon: "box",
      items: [
        { href: "/app/stock", icon: "box", label: "Stock", subtitle: "Products, prices and what's left" },
        { href: "/app/stock/history", icon: "clock", label: "Stock history", subtitle: "Every movement: sales, restocks, changes and damage" },
        ...(manager ? [{ href: "/app/stock/damage", icon: "alert-triangle" as IconName, label: "Damaged goods", subtitle: "Broken, spoilt or expired stock" }] : []),
        ...(b.includeCosts ? [{ href: "/app/purchases", icon: "truck" as IconName, label: "Goods bought", subtitle: "What you bought into stock and what it cost" }] : []),
        ...(manager ? [{ href: "/app/import", icon: "upload-cloud" as IconName, label: "Import from Excel", subtitle: "Bring in a stock list or past sales" }] : []),
      ],
    },
    ...(owner
      ? [
          {
            title: "Insights",
            icon: "bar-chart" as IconName,
            items: [{ href: "/app/analytics", icon: "bar-chart" as IconName, label: "Analytics", subtitle: "Trends, profit and best sellers" }],
          },
        ]
      : []),
    {
      title: "People",
      icon: "users",
      items: [
        { href: "/app/customers", icon: "users", label: "Customers", subtitle: "Contacts, purchases and balances" },
        ...(b.includeCosts ? [{ href: "/app/suppliers", icon: "truck" as IconName, label: "Suppliers", subtitle: "Who you buy from and what you owe" }] : []),
        ...(manager ? [{ href: "/app/team", icon: "users" as IconName, label: "Team", subtitle: "Roles, staff IDs and branches" }] : []),
      ],
    },
    {
      title: "Business",
      icon: "home",
      items: [
        ...(owner
          ? [{ href: "/app/branches", icon: "home" as IconName, label: "Branches", subtitle: `${b.branches.length} ${b.branches.length === 1 ? "branch" : "branches"} · working in ${b.branch.name}` }]
          : []),
        ...(manager ? [{ href: "/app/settings", icon: "sliders" as IconName, label: "Business settings", subtitle: "Logo and business information" }] : []),
        { href: "/app/profile", icon: "users", label: "My profile", subtitle: "Your details and password" },
      ],
    },
    {
      title: "This device",
      icon: "monitor",
      items: [
        {
          href: "/app/sync",
          icon: "refresh-cw",
          label: "Sync",
          subtitle: failed ? `${failed} need${failed === 1 ? "s" : ""} attention${waiting ? ` · ${waiting} waiting` : ""}` : waiting ? `${waiting} waiting to sync` : "Everything is synced",
          tone: failed ? "danger" : waiting ? "warning" : undefined,
        },
        ...(session.isAdmin ? [{ href: "/admin", icon: "shield" as IconName, label: "Web access", subtitle: "Requests, accounts and invites", external: true }] : []),
      ],
    },
  ];

  return (
    <>
      <PageHeader title="More" />

      {/* Account: who's signed in, where, and the app's own controls. */}
      <section className="rounded-[22px] bg-ra-paper-deep p-5 sm:p-6 mb-6 flex flex-col lg:flex-row lg:items-center gap-5">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <span className="w-14 h-14 rounded-full bg-ra-brand-tint text-ra-brand-text text-[18px] font-semibold inline-flex items-center justify-center shrink-0">
            {initials(session)}
          </span>
          <div className="min-w-0">
            <p className="text-[19px] font-semibold tracking-[-0.3px] truncate">{session.fullName || "Your account"}</p>
            <p className="text-[13.5px] text-ra-stone truncate">{session.email}</p>
            <p className="mt-1.5 flex items-center gap-2 flex-wrap text-[13.5px] text-ra-graphite">
              <Badge tone="brand">{ROLE_LABEL[b.role] ?? b.role}</Badge>
              <span className="truncate">
                {b.business.name} · {b.branch.name}
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:w-auto">
          <div className="sm:w-[280px]">
            <p className="text-[12px] font-medium text-ra-stone mb-1.5 ml-0.5">Appearance</p>
            <ThemeSwitch />
          </div>
          <div className="flex gap-2 sm:self-end">
            <div className="w-[150px] empty:hidden">
              <InstallButton compact />
            </div>
            <SignOutButton
              showIcon
              className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-[11px] border border-ra-line bg-ra-card text-[13.5px] font-medium text-ra-red-text hover:bg-ra-wash disabled:opacity-50"
            />
          </div>
        </div>
      </section>

      {/* Destinations, grouped, flowing into columns on wide screens. */}
      <div className="columns-1 md:columns-2 gap-5">
        {sections
          .filter((s) => s.items.length > 0)
          .map((s) => (
            <section key={s.title} className="break-inside-avoid mb-5 rounded-[20px] bg-ra-card border border-ra-line overflow-hidden">
              <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-2 text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone">
                <Icon name={s.icon} size={15} />
                {s.title}
              </h2>
              <ul className="px-1.5 pb-1.5">
                {s.items.map((item) => (
                  <li key={item.href}>
                    <Tile item={item} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
      <p className="text-center text-[12px] text-ra-pebble mt-2">Record Am web · PYTHRON Labs</p>
    </>
  );
}

function Tile({ item }: { item: Item }) {
  const inner = (
    <>
      <span
        className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 ${
          item.tone === "danger" ? "bg-ra-red-tint text-ra-red-text" : item.tone === "warning" ? "bg-ra-amber-tint text-ra-amber-text" : "bg-ra-paper-deep text-ra-ink"
        }`}
      >
        <Icon name={item.icon} size={20} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium">{item.label}</span>
        <span className="block text-[13px] text-ra-stone truncate">{item.subtitle}</span>
      </span>
      <Icon name="chevron-right" size={18} className="text-ra-pebble lg:opacity-0 lg:group-hover:opacity-100 transition-opacity" />
    </>
  );
  const cls = "group flex items-center gap-3 px-2.5 py-2.5 rounded-[14px] hover:bg-ra-wash transition-colors";
  return item.external ? (
    <a href={item.href} className={cls}>
      {inner}
    </a>
  ) : (
    <Link href={item.href} className={cls}>
      {inner}
    </Link>
  );
}
