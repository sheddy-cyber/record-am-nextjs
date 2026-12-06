"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { firstName, useAppSession } from "@/components/app/AppSession";
import { BusinessBadge } from "@/components/app/AppShell";
import { useBusiness } from "@/components/app/Business";
import { InstallCard } from "@/components/app/Install";
import { PageHeader } from "@/components/app/Page";
import { VoiceButton } from "@/components/app/Voice";
import { ActivityRow, EmptyRow, ListCard, LoadError, SavedCopyNote } from "@/components/app/records";
import Icon, { type IconName } from "@/components/ra/Icon";
import { count, naira, nairaParts } from "@/lib/format";
import { branchStock, fetchDashboard, stockAlerts, withTodayProfit } from "@/lib/data/queries";
import { overlayDashboard } from "@/lib/data/overlay";
import { useMemo } from "react";
import { useLoader } from "@/lib/data/useLoader";

// Same greeting rule as the phone app's Home.
const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};
const noop = () => () => {};

export default function HomePage() {
  const { session } = useAppSession();
  const b = useBusiness();
  const hello = useSyncExternalStore(noop, greeting, () => "Welcome");
  const today = useSyncExternalStore(
    noop,
    () => new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long" }).format(new Date()),
    () => "",
  );
  // Loads alongside the products; reloads after every save.
  const dash = useLoader(`dashboard:${b.branch.id}:${b.includeCosts}`, () => fetchDashboard(b.business.id, b.branch.id, b.includeCosts));
  // Today's figures with records still waiting on this device; profit once
  // the products' costs are here; alerts from live stock.
  const d = useMemo(() => {
    if (!dash.data) return undefined;
    const withProfit = b.productsReady ? withTodayProfit(dash.data, b.products, b.includeCosts) : { ...dash.data, todayProfit: null };
    return overlayDashboard(withProfit, b.pending, b.includeCosts);
  }, [dash.data, b.pending, b.includeCosts, b.products, b.productsReady]);
  const alerts = useMemo(() => stockAlerts(b.products, b.branch.id), [b.products, b.branch.id]);
  const hero = nairaParts(d?.todaySales ?? 0);

  return (
    <>
      <PageHeader overline={today} title={`${hello}, ${firstName(session)}`} actions={<VoiceButton />} />
      <BusinessBadge className="lg:hidden -mt-3 mb-6" />

      <div className="flex flex-col gap-5">
        {dash.error && <LoadError message="Couldn't refresh today's figures." onRetry={dash.reload} />}
        <SavedCopyNote at={dash.savedAt} />

        <section aria-label="Sales today">
          <p className="text-[14px] font-medium text-ra-graphite">Sales today</p>
          <p className="ra-num font-semibold tracking-[-1.3px] text-[44px] leading-[52px] lg:text-[52px] lg:leading-[60px] mt-1" aria-live="polite">
            {d ? (
              <>
                {hero.sign}
                {hero.whole}
                <span className="text-[26px] text-ra-stone tracking-[-0.4px]">.{hero.kobo}</span>
              </>
            ) : (
              <span className="inline-block w-48 h-12 rounded-[12px] bg-ra-paper-deep animate-pulse align-middle" />
            )}
          </p>
          {d && (
            <p className="text-[14px] font-medium text-ra-graphite ra-num mt-1.5 flex flex-wrap gap-x-3">
              <span>
                {count(d.todaySalesCount)} {d.todaySalesCount === 1 ? "entry" : "entries"}
              </span>
              {d.todayProfit !== null && (
                <span className={d.todayProfit >= 0 ? "text-ra-green-text" : "text-ra-red-text"}>Profit {naira(d.todayProfit)}</span>
              )}
            </p>
          )}
        </section>

        <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
          <Quick href="/app/sales/new" icon="receipt" label="Record sale" primary />
          {b.canManageStock ? <Quick href="/app/stock/new" icon="box" label="Add stock" /> : <Quick href="/app/stock" icon="box" label="Stock" />}
          <Quick href="/app/expenses/new" icon="minus-circle" label="Expense" />
          <Quick href="/app/debts" icon="credit-card" label="Debts" />
        </div>

        <InstallCard />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <Stat label="Expenses today" value={d ? naira(d.todayExpenses) : null} href="/app/expenses" />
          <Stat label="Owed to you" value={d ? naira(d.outstandingDebts) : null} href="/app/debts" tone={d && d.outstandingDebts > 0 ? "red" : undefined} />
          <Stat
            label="Stock alerts"
            value={b.productsLoading ? null : `${alerts.out.length} out · ${alerts.low.length} low`}
            href="/app/stock?filter=alerts"
            tone={alerts.out.length + alerts.low.length > 0 ? "amber" : undefined}
          />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[3fr_2fr] gap-5 items-start">
          <ListCard
            title="Recent activity"
            action={
              <Link href="/app/sales" className="text-[14px] font-medium text-ra-brand-text hover:opacity-70">
                See all
              </Link>
            }
            empty={d && d.recent.length === 0 ? <EmptyRow text="No sales or debt payments yet today. Record your first sale." /> : undefined}
          >
            {d ? d.recent.map((a) => <ActivityRow key={`${a.kind}-${a.id}`} a={a} showDay />) : <SkeletonRows />}
          </ListCard>

          <ListCard
            title="Needs restocking"
            action={
              <Link href="/app/stock?filter=alerts" className="text-[14px] font-medium text-ra-brand-text hover:opacity-70">
                Stock
              </Link>
            }
            empty={!b.productsLoading && alerts.out.length + alerts.low.length === 0 ? <EmptyRow text="Nothing is running low." /> : undefined}
          >
            {!b.productsLoading ? (
              [...alerts.out, ...alerts.low].slice(0, 6).map((p) => {
                const qty = branchStock(p, b.branch.id);
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-ra-line-soft last:border-0">
                    <span className="text-[15px] truncate">{p.name}</span>
                    <span className={`text-[14px] font-medium ra-num shrink-0 ${qty <= 0 ? "text-ra-red-text" : "text-ra-amber-text"}`}>
                      {qty <= 0 ? "Out of stock" : `${count(qty)} ${p.unit} left`}
                    </span>
                  </li>
                );
              })
            ) : (
              <SkeletonRows />
            )}
          </ListCard>
        </div>
      </div>
    </>
  );
}

function Quick({ href, icon, label, primary }: { href: string; icon: IconName; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex flex-col items-center justify-center gap-1.5 min-h-[76px] px-1 rounded-[16px] text-[13px] font-medium text-center leading-tight transition-[transform,opacity] active:scale-[0.97] ${
        primary ? "bg-ra-ink text-ra-on-ink hover:opacity-90" : "bg-ra-card border border-ra-line text-ra-ink hover:border-ra-line-strong"
      }`}
    >
      <Icon name={icon} size={22} />
      {label}
    </Link>
  );
}

function Stat({ label, value, href, tone }: { label: string; value: string | null; href: string; tone?: "red" | "amber" }) {
  return (
    <Link href={href} className="rounded-[18px] bg-ra-card border border-ra-line p-4 hover:border-ra-line-strong transition-colors flex items-center justify-between gap-3">
      <span>
        <span className="block text-[13px] font-medium text-ra-stone">{label}</span>
        {value === null ? (
          <span className="block mt-1 w-24 h-6 rounded-[8px] bg-ra-paper-deep animate-pulse" />
        ) : (
          <span className={`block mt-0.5 text-[20px] font-semibold tracking-[-0.4px] ra-num ${tone === "red" ? "text-ra-red-text" : tone === "amber" ? "text-ra-amber-text" : ""}`}>
            {value}
          </span>
        )}
      </span>
      <Icon name="chevron-right" size={18} className="text-ra-pebble" />
    </Link>
  );
}

function SkeletonRows() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
          <span className="w-10 h-10 rounded-[12px] bg-ra-paper-deep animate-pulse" />
          <span className="flex-1 h-4 rounded bg-ra-paper-deep animate-pulse" />
        </li>
      ))}
    </>
  );
}
