"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { firstName, useAppSession } from "@/components/app/AppSession";
import Avatar from "@/components/app/Avatar";
import { BranchPill } from "@/components/app/BranchSwitcher";
import { useBusiness } from "@/components/app/Business";
import BusinessAvatar from "@/components/app/BusinessAvatar";
import { InstallCard } from "@/components/app/Install";
import { outboxCounts } from "@/components/app/SyncStatus";
import { VoiceButton } from "@/components/app/Voice";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Icon, { type IconName } from "@/components/ra/Icon";
import { setAmountsVisible, useAmountsVisible } from "@/lib/client/amountsVisible";
import { useNotifications } from "@/lib/client/notifications";
import { count, naira, nairaParts, timeOf } from "@/lib/format";
import { useOutbox, syncOutbox } from "@/lib/data/outbox";
import { overlayDashboard, overlayDebts, type ShownActivity } from "@/lib/data/overlay";
import { branchStock, fetchDashboard, fetchOpenDebts, stockAlerts, withTodayProfit } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";
import { CURRENCY_SYMBOL } from "@/lib/shared/constants";

// Same greeting rule as the phone app's Home.
const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};
const noop = () => () => {};

/** The phone's quick actions: Sell, Add stock, Expense, Debt. */
const QUICK: { icon: IconName; label: string; href: string; primary?: boolean; stockOnly?: boolean }[] = [
  { icon: "receipt", label: "Sell", href: "/app/sales/new", primary: true },
  { icon: "box", label: "Add stock", href: "/app/stock/new", stockOnly: true },
  { icon: "cash", label: "Expense", href: "/app/expenses/new" },
  { icon: "user", label: "Debt", href: "/app/debts/new" },
];

type Attention = { key: string; icon: IconName; tone: "danger" | "warning" | "neutral"; title: string; detail: string; href?: string; onClick?: () => void };

export default function HomePage() {
  const { session, online } = useAppSession();
  const b = useBusiness();
  const router = useRouter();
  const hello = useSyncExternalStore(noop, greeting, () => "Welcome");
  const today = useSyncExternalStore(
    noop,
    () => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date()),
    () => "",
  );
  const visible = useAmountsVisible(b.business.id);
  const unread = useNotifications(b.userId).filter((n) => !n.read).length;
  const outbox = useOutbox();
  const { waiting, failed } = outboxCounts(outbox.items);

  // Loads alongside the products; reloads after every save.
  const dash = useLoader(`dashboard:${b.branch.id}:${b.includeCosts}`, () => fetchDashboard(b.business.id, b.branch.id, b.includeCosts));
  const debts = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  // Today's figures with records still waiting on this device; profit once
  // the products' costs are here; alerts from live stock.
  const d = useMemo(() => {
    if (!dash.data) return undefined;
    const withProfit = b.productsReady ? withTodayProfit(dash.data, b.products, b.includeCosts) : { ...dash.data, todayProfit: null };
    return overlayDashboard(withProfit, b.pending, b.includeCosts);
  }, [dash.data, b.pending, b.includeCosts, b.products, b.productsReady]);
  const alerts = useMemo(() => stockAlerts(b.products, b.branch.id), [b.products, b.branch.id]);
  const overdue = useMemo(
    () => overlayDebts(debts.data ?? [], b.pending).filter((x) => x.due_date && new Date(x.due_date) < new Date() && x.status !== "settled").length,
    [debts.data, b.pending],
  );
  const hero = nairaParts(d?.todaySales ?? 0);
  const outstanding = d?.outstandingDebts ?? 0;
  const profit = d?.todayProfit ?? null;

  // Only what genuinely needs a decision, in the phone's order.
  const attention: Attention[] = [];
  const unsynced = waiting + failed;
  if (unsynced > 0)
    attention.push({
      key: "sync",
      icon: outbox.syncing ? "refresh-cw" : "upload-cloud",
      tone: failed > 0 ? "danger" : "neutral",
      title: outbox.syncing ? "Syncing your records…" : `${unsynced} ${unsynced === 1 ? "record" : "records"} not yet synced`,
      detail: !online ? "Will sync when you are back online" : failed > 0 ? "Some were refused. Open Sync to see why" : "Tap to sync now",
      ...(failed > 0 || !online ? { href: "/app/sync" } : { onClick: () => void syncOutbox(b.userId) }),
    });
  if (alerts.out.length > 0)
    attention.push({
      key: "out",
      icon: "alert-circle",
      tone: "danger",
      title: `${alerts.out.length} ${alerts.out.length === 1 ? "product is" : "products are"} out of stock`,
      detail: "Restock before customers ask",
      href: "/app/stock?filter=out",
    });
  if (alerts.low.length > 0)
    attention.push({ key: "low", icon: "box", tone: "warning", title: `${alerts.low.length} running low`, detail: "Review stock levels", href: "/app/stock?filter=alerts" });
  if (overdue > 0 || outstanding > 0)
    attention.push({
      key: "debts",
      icon: "clock",
      tone: overdue > 0 ? "warning" : "neutral",
      title: overdue > 0 ? `${overdue} overdue ${overdue === 1 ? "debt" : "debts"}` : "Money owed to you",
      detail: visible ? `${naira(outstanding)} outstanding` : "Outstanding balance hidden",
      href: "/app/debts",
    });

  return (
    <>
      {/* Header: date and greeting, then offline, notifications and the business. */}
      {/* Phones: date and the buttons share the top line, so the greeting gets the full width.
          Wider screens: date and greeting on the left, the buttons on the right. */}
      <header className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
        <div className="flex items-center justify-between gap-3 sm:contents">
          <p className="text-[13px] font-medium text-ra-stone sm:hidden">{today}</p>
          <div className="flex items-center gap-2.5 shrink-0 sm:order-2">
            <VoiceButton />
            {!online && (
              <Link href="/app/sync" aria-label="Offline" className="w-10 h-10 rounded-full bg-ra-red-tint text-ra-red-text inline-flex items-center justify-center">
                <Icon name="wifi-off" size={19} />
              </Link>
            )}
            <Link href="/app/notifications" aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"} className="relative w-10 h-10 rounded-full border border-ra-line bg-ra-card inline-flex lg:hidden items-center justify-center hover:border-ra-line-strong">
              <Icon name="bell" size={19} />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-ra-red text-white text-[11px] font-semibold inline-flex items-center justify-center ra-num">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <Link href="/app/settings" aria-label="Business settings" className="active:scale-[0.92] transition-transform">
              <BusinessAvatar name={b.business.name || "My Business"} logoUrl={b.business.logo_url} size={38} />
            </Link>
          </div>
        </div>
        <div className="flex-1 min-w-0 sm:order-1">
          <p className="hidden sm:block text-[13px] font-medium text-ra-stone mb-1">{today}</p>
          <h1 className="text-[30px] leading-[36px] lg:text-[34px] lg:leading-[40px] font-semibold tracking-[-0.9px] line-clamp-2">
            {hello}
            {firstName(session) ? `, ${firstName(session)}` : ""}
          </h1>
        </div>
      </header>
      <BranchPill className="mb-6" />

      <div className="flex flex-col gap-6">
        {dash.error && <LoadError message="Couldn't refresh today's figures." onRetry={dash.reload} />}
        <SavedCopyNote at={dash.savedAt} />

        {/* Today, with the quick actions beside it on wide screens. */}
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between xl:gap-10">
        <section aria-label="Sales today" className="min-w-0 xl:flex-1">
          <div className="flex items-center justify-between max-w-[520px]">
            <p className="text-[14px] font-medium text-ra-graphite">Sales today</p>
            <button
              type="button"
              onClick={() => setAmountsVisible(b.business.id, !visible)}
              aria-label={visible ? "Hide amounts" : "Show amounts"}
              aria-pressed={!visible}
              className="w-8 h-8 -mr-1.5 inline-flex items-center justify-center rounded-[10px] text-ra-stone hover:text-ra-ink hover:bg-ra-wash"
            >
              <Icon name={visible ? "eye" : "eye-off"} size={17} />
            </button>
          </div>
          <p className="ra-num font-semibold tracking-[-1.2px] text-[46px] leading-[54px] lg:text-[52px] lg:leading-[60px] mt-0.5" aria-live="polite">
            {!d ? (
              <span className="inline-block w-48 h-11 rounded-[10px] bg-ra-paper-deep animate-pulse align-middle" />
            ) : visible ? (
              <>
                {hero.sign}
                {hero.whole}
                <span className="text-[26px] text-ra-stone tracking-[-0.4px]">.{hero.kobo}</span>
              </>
            ) : (
              `${CURRENCY_SYMBOL} ••••••`
            )}
          </p>
          {d && (
            <p className="text-[14px] font-medium text-ra-graphite ra-num mt-1.5 flex flex-wrap items-center gap-2">
              <span>
                {count(d.todaySalesCount)} {d.todaySalesCount === 1 ? "sale" : "sales"}
              </span>
              {b.includeCosts && profit !== null && (
                <>
                  <Dot />
                  <span className={profit >= 0 ? "text-ra-green-text" : "text-ra-red-text"}>
                    {visible ? `${profit >= 0 ? "+" : "−"}${naira(Math.abs(profit))} profit` : "•••• profit"}
                  </span>
                </>
              )}
              {b.includeCosts && d.todayExpenses > 0 && (
                <>
                  <Dot />
                  <span>{visible ? `${naira(d.todayExpenses)} spent` : "•••• spent"}</span>
                </>
              )}
            </p>
          )}
        </section>

        {/* Quick actions */}
        <div className="grid grid-cols-4 gap-2.5 w-full max-w-[640px] xl:w-[480px] xl:shrink-0">
          {QUICK.map((a) => {
            const href = a.stockOnly && !b.canManageStock ? "/app/stock" : a.href;
            const label = a.stockOnly && !b.canManageStock ? "Stock" : a.label;
            return (
              <Link
                key={a.label}
                href={href}
                className={`flex flex-col items-center justify-center gap-1.5 min-h-[76px] px-1 rounded-[16px] text-[13px] font-semibold tracking-[-0.2px] text-center leading-tight transition-[transform,opacity] active:scale-[0.94] ${
                  a.primary ? "bg-ra-ink text-ra-on-ink hover:opacity-90" : "bg-ra-card border border-ra-line text-ra-ink hover:border-ra-line-strong"
                }`}
              >
                <Icon name={a.icon} size={22} />
                {label}
              </Link>
            );
          })}
        </div>

        </div>

        <InstallCard />

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 xl:gap-8 items-start">
          {/* Recent activity */}
          <section className="xl:order-1">
            <div className="flex items-baseline justify-between mb-2.5">
              <h2 className="text-[17px] font-semibold tracking-[-0.3px]">Recent activity</h2>
              {d && d.recent.length > 0 && (
                <Link href="/app/sales" className="text-[14px] font-medium text-ra-brand-text hover:opacity-70">
                  See all
                </Link>
              )}
            </div>
            {!d ? (
              <div className="rounded-[18px] bg-ra-card border border-ra-line h-[180px] animate-pulse" />
            ) : d.recent.length === 0 ? (
              <div className="rounded-[18px] bg-ra-card border border-ra-line flex flex-col items-center text-center px-6 py-7">
                <Icon name="receipt" size={22} className="text-ra-pebble" />
                <p className="mt-2 text-[15px] font-medium">No sales yet today</p>
                <p className="mt-1 text-[13px] text-ra-stone max-w-[320px]">When you record a sale or a customer pays a debt, it shows up here.</p>
              </div>
            ) : (
              <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                {d.recent.slice(0, 8).map((a) => (
                  <RecentRow key={`${a.kind}-${a.id}`} a={a} hidden={!visible} onOpen={() => router.push(`/app/sales?open=${a.kind}:${a.id}`)} />
                ))}
              </ul>
            )}
          </section>

          {/* Needs attention */}
          {attention.length > 0 && (
            <section className="xl:order-2 xl:sticky xl:top-8">
              <h2 className="text-[17px] font-semibold tracking-[-0.3px] mb-2.5">Needs attention</h2>
              <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                {attention.map((item) => (
                  <li key={item.key} className="border-b border-ra-line-soft last:border-0">
                    <AttentionRow item={item} />
                  </li>
                ))}
              </ul>
              {alerts.out.length + alerts.low.length > 0 && (
                <ul className="mt-3 rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                  {[...alerts.out, ...alerts.low].slice(0, 6).map((p) => {
                    const qty = branchStock(p, b.branch.id);
                    return (
                      <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-ra-line-soft last:border-0">
                        <span className="text-[14.5px] truncate">{p.name}</span>
                        <span className={`text-[13.5px] font-medium ra-num shrink-0 ${qty <= 0 ? "text-ra-red-text" : "text-ra-amber-text"}`}>
                          {qty <= 0 ? "Out of stock" : `${count(qty)} ${p.unit} left`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

const Dot = () => <span aria-hidden="true" className="w-[3px] h-[3px] rounded-full bg-ra-pebble" />;

const TONE = {
  danger: "bg-ra-red-tint text-ra-red",
  warning: "bg-ra-amber-tint text-ra-amber",
  neutral: "bg-ra-paper-deep text-ra-graphite",
};
const TONE_CUT = { danger: "var(--ra-red-tint)", warning: "var(--ra-amber-tint)", neutral: "var(--ra-paper-deep)" };

function AttentionRow({ item }: { item: Attention }) {
  const inner = (
    <>
      <span style={{ ["--ra-icon-cut" as string]: TONE_CUT[item.tone] }} className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center shrink-0 ${TONE[item.tone]}`}>
        <Icon name={item.icon} size={17} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium truncate">{item.title}</span>
        <span className="block text-[12.5px] text-ra-stone truncate">{item.detail}</span>
      </span>
      <Icon name="chevron-right" size={16} className="text-ra-pebble" />
    </>
  );
  const cls = "w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-ra-wash";
  return item.href ? (
    <Link href={item.href} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={item.onClick} className={cls}>
      {inner}
    </button>
  );
}

const methodName = (m?: string) => (m === "mixed" ? "Split payment" : m === "pos" ? "POS" : (m?.replace("_", " ") || "cash").replace(/^\w/, (c) => c.toUpperCase()));

/** One sale or debt payment, as Home lists them on the phone. */
function RecentRow({ a, hidden, onOpen }: { a: ShownActivity; hidden: boolean; onOpen: () => void }) {
  const repayment = a.kind === "debt_repayment";
  const name = a.customer_name || "Walk-in customer";
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-ra-wash">
        <Avatar name={a.customer_name || "Walk-in"} size={36} />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-medium truncate">{name}</span>
          <span className="block text-[12.5px] text-ra-stone truncate">
            {repayment ? "Debt payment" : a.items_summary || "Sale"} · {timeOf(a.created_at)}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className={`block text-[15px] font-semibold ra-num ${repayment ? "text-ra-green-text" : ""}`}>{hidden ? "••••" : `+${naira(a.amount_paid)}`}</span>
          <span className={`block text-[12.5px] truncate ${a.pending ? "text-ra-amber-text" : a.amount_owed > 0 ? "text-ra-red-text" : "text-ra-stone"}`}>
            {a.pending ? "Not synced" : a.amount_owed > 0 ? (hidden ? "Owes ••••" : `Owes ${naira(a.amount_owed)}`) : methodName(a.payment_method)}
          </span>
        </span>
      </button>
    </li>
  );
}
