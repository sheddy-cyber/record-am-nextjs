"use client";

import Link from "next/link";
import Icon, { type IconName } from "@/components/ra/Icon";
import SignOutButton from "@/components/auth/SignOutButton";
import { PageHeader } from "@/components/app/Page";
import { useAppSession } from "@/components/app/AppSession";
import { InstallButton } from "@/components/app/Install";
import { outboxCounts } from "@/components/app/SyncStatus";
import { useOutbox } from "@/lib/data/outbox";
import { useBusiness } from "@/components/app/Business";
import { Button, buttonClass } from "@/components/ra/ui";
import BusinessAvatar from "@/components/app/BusinessAvatar";
import Sheet from "@/components/app/Sheet";
import { useState } from "react";
import { useThemePref } from "@/lib/client/theme";
import { fetchOpenDebts } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";
import { ROLE_LABEL } from "@/lib/shared/constants";

type Item = { href?: string; onClick?: () => void; icon: IconName; label: string; subtitle: string; external?: boolean; tone?: "danger" | "warning" };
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
  const themePref = useThemePref();
  const debts = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  const unpaid = (debts.data ?? []).length;
  const [importOpen, setImportOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  // The phone's permissions (lib/permissions.ts).
  const owner = b.role === "owner";
  const manager = owner || b.role === "manager";
  const canViewPurchases = b.includeCosts;
  const openCount = b.branches.length || 1;

  const sections: Section[] = [
    {
      title: "Reports & Insights",
      icon: "bar-chart-2",
      items: [
        ...(owner ? [{ href: "/app/analytics", icon: "bar-chart-2" as IconName, label: "Analytics", subtitle: "Trends, profit and best sellers" }] : []),
        { href: "/app/balance", icon: "sliders", label: "Daily Balance", subtitle: b.includeCosts ? "Cash reconciliation, profit, and day close" : "End of day register and sales reconciliation" },
        { onClick: () => setImportOpen(true), icon: "file-text", label: "Import from Excel", subtitle: "Bring in past sales or a stock list" },
      ],
    },
    {
      title: "Operations",
      icon: "grid",
      items: [
        {
          href: "/app/debts",
          icon: "credit-card",
          label: "Customer Debts",
          subtitle: unpaid > 0 ? `${unpaid} unpaid ${unpaid === 1 ? "debt" : "debts"}` : "Track customer balances, settlements & reminders",
        },
        { href: "/app/expenses", icon: "minus-circle", label: "Expenses", subtitle: "Rent, transport, salaries and more" },
        { href: "/app/market-list", icon: "shopping-cart", label: "Market List", subtitle: "What customers asked you to stock" },
        ...(manager ? [{ href: "/app/stock/damage", icon: "alert-octagon" as IconName, label: "Damaged Goods", subtitle: "Broken, spoilt or expired stock" }] : []),
        { href: "/app/stock/history", icon: "list", label: "Stock History", subtitle: "Every stock movement, in order" },
      ],
    },
    {
      title: "People",
      icon: "users",
      items: [
        { href: "/app/customers", icon: "users", label: "Customers", subtitle: "Contacts, purchases and balances" },
        ...(canViewPurchases ? [{ href: "/app/suppliers", icon: "package" as IconName, label: "Suppliers & Purchases", subtitle: "Who you buy from and what you owe" }] : []),
      ],
    },
    {
      title: "Account",
      icon: "user",
      items: [
        { href: "/app/profile", icon: "user", label: "My Profile", subtitle: session.fullName || "Edit your details" },
        {
          href: "/app/appearance",
          icon: "contrast",
          label: "Appearance",
          subtitle: themePref === "system" ? "Matches your device" : themePref === "dark" ? "Dark" : "Light",
        },
        ...(owner
          ? [{ href: "/app/branches", icon: "map-pin" as IconName, label: "Branches", subtitle: `${openCount} ${openCount === 1 ? "branch" : "branches"} · Working in ${b.branch.name || "Main branch"}` }]
          : []),
        ...(manager
          ? [
              { href: "/app/team", icon: "users" as IconName, label: "Team", subtitle: "Roles, staff IDs and branches" },
              { href: "/app/settings", icon: "settings" as IconName, label: "Business Settings", subtitle: b.business.name || "Manage your setup" },
            ]
          : []),
        { href: "/app/about", icon: "info", label: "About Record Am", subtitle: "Version and credits" },
        { onClick: () => setSigningOut(true), icon: "log-out", label: "Sign out", subtitle: "", tone: "danger" },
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

  const card = (
    <>
      <BusinessAvatar name={b.business.name || "Business"} logoUrl={b.business.logo_url} size={52} />
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-semibold tracking-[-0.3px] truncate">{b.business.name}</p>
        <p className="text-[13px] text-ra-stone mt-[3px] truncate">
          {session.fullName ? `${session.fullName} · ` : ""}
          {ROLE_LABEL[b.role] ?? b.role}
          {b.staffId ? ` · ${b.staffId}` : ""}
          {b.branch.name ? ` · ${b.branch.name}` : ""}
        </p>
      </div>
    </>
  );

  return (
    <>
      <PageHeader title="More" />

      {/* The business, who's signed in and where; opens Business Settings for owners and managers. */}
      <section className="rounded-[22px] bg-ra-card border border-ra-line p-3.5 sm:p-4 mb-6 flex flex-col sm:flex-row sm:items-center gap-4">
        {manager ? (
          <Link href="/app/settings" className="flex items-center gap-3.5 min-w-0 flex-1 rounded-[14px] -m-1 p-1 hover:bg-ra-wash">
            {card}
          </Link>
        ) : (
          <div className="flex items-center gap-3.5 min-w-0 flex-1">{card}</div>
        )}
        <div className="w-full sm:w-[160px] empty:hidden">
          <InstallButton compact />
        </div>
      </section>

      {/* Destinations, grouped as on the phone, flowing into columns on wide screens. */}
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
                  <li key={item.label}>
                    <Tile item={item} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
      <p className="text-center text-[12px] text-ra-pebble mt-2">Record Am web · PYTHRON Labs</p>

      {importOpen && (
        <Sheet title="Import from Excel" onClose={() => setImportOpen(false)}>
          <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Choose what the file contains. CSV files work too.</p>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden">
            {[
              { href: "/app/import?type=sales", icon: "receipt" as IconName, title: "Sales", subtitle: "Past sales, with dates, items and amounts paid" },
              { href: "/app/import?type=stock", icon: "box" as IconName, title: "Stock", subtitle: "Products with prices and quantities" },
            ].map((o) => (
              <li key={o.title} className="border-b border-ra-line-soft last:border-0">
                <Link href={o.href} className="flex items-center gap-3 px-3.5 py-3 hover:bg-ra-wash">
                  <span className="w-9 h-9 rounded-[11px] bg-ra-paper-deep inline-flex items-center justify-center shrink-0">
                    <Icon name={o.icon} size={18} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-medium">{o.title}</span>
                    <span className="block text-[12.5px] text-ra-stone truncate">{o.subtitle}</span>
                  </span>
                  <Icon name="chevron-right" size={16} className="text-ra-pebble" />
                </Link>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {signingOut && (
        <Sheet title="Sign out?" onClose={() => setSigningOut(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">Records you made offline will finish syncing first.</p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setSigningOut(false)}>
              Cancel
            </Button>
            <SignOutButton className={`${buttonClass("danger", "md", true)}`} />
          </div>
        </Sheet>
      )}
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
        <span className={`block text-[15px] font-medium ${item.tone === "danger" && item.label === "Sign out" ? "text-ra-red-text" : ""}`}>{item.label}</span>
        {item.subtitle ? <span className="block text-[13px] text-ra-stone truncate">{item.subtitle}</span> : null}
      </span>
      <Icon name="chevron-right" size={18} className="text-ra-pebble lg:opacity-0 lg:group-hover:opacity-100 transition-opacity" />
    </>
  );
  const cls = "group flex items-center gap-3 px-2.5 py-2.5 rounded-[14px] hover:bg-ra-wash transition-colors";
  if (item.onClick)
    return (
      <button type="button" onClick={item.onClick} className={`${cls} w-full text-left`}>
        {inner}
      </button>
    );
  return item.external ? (
    <a href={item.href} className={cls}>
      {inner}
    </a>
  ) : (
    <Link href={item.href ?? "/app/more"} className={cls}>
      {inner}
    </Link>
  );
}
