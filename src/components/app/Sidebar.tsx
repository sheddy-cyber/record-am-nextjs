"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import BrandMark from "@/components/ra/BrandMark";
import Icon from "@/components/ra/Icon";
import SignOutButton from "@/components/auth/SignOutButton";
import type { LocalSession } from "@/lib/client/session";
import { useNotifications } from "@/lib/client/notifications";
import { useOutbox } from "@/lib/data/outbox";
import { overlayDebts } from "@/lib/data/overlay";
import { branchStock, fetchOpenDebts } from "@/lib/data/queries";
import { fetchRequests, overlayRequests } from "@/lib/data/requests";
import { useLoader } from "@/lib/data/useLoader";
import { ROLE_LABEL } from "@/lib/shared/constants";
import { initials } from "./AppSession";
import { BranchSwitcherSheet, useCanSwitchBranch } from "./BranchSwitcher";
import { useBusiness } from "./Business";
import BusinessAvatar from "./BusinessAvatar";
import { InstallSheet, useInstallAction } from "./Install";
import { SIDEBAR_GROUPS, isActive, type NavItem } from "./nav";
import { outboxCounts } from "./SyncStatus";
import ThemeSwitch from "./ThemeSwitch";

/* ── Open or folded ─────────────────────────────────────────────────────────
   Folded to icons on smaller laptops (under 1280px) so the page gets the room,
   open on wider screens, unless the person has chosen one; the choice is kept. */

const PREF_KEY = "record-am:sidebar";
const PREF_EVENT = "ra:sidebar";
type Pref = "auto" | "open" | "folded";

const readPref = (): Pref => {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === "open" || v === "folded" ? v : "auto";
  } catch {
    return "auto";
  }
};
const subscribePref = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(PREF_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PREF_EVENT, cb);
  };
};
const WIDE = "(min-width: 1280px)";
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

function useFolded() {
  const pref = useSyncExternalStore(subscribePref, readPref, () => "auto" as Pref);
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);
  const folded = pref === "folded" || (pref === "auto" && !wide);
  const toggle = useCallback(() => {
    try {
      localStorage.setItem(PREF_KEY, folded ? "open" : "folded");
    } catch {
      /* private browsing: it just won't be remembered */
    }
    window.dispatchEvent(new Event(PREF_EVENT));
  }, [folded]);
  return { folded, toggle };
}

/** "[" folds and opens the sidebar, as in other desktop apps; never while typing or in a pop-up. */
function useToggleKey(toggle: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[role="dialog"]') || !window.matchMedia("(min-width: 1024px)").matches) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
}

/* ── Labels for the folded icons ────────────────────────────────────────────
   One tooltip, placed beside whatever is hovered or focused. It sits outside
   the scrolling menu, so the menu can't cut it off. */

type Tip = { text: string; top: number; left: number } | null;

function useTips(enabled: boolean) {
  const [tip, setTip] = useState<Tip>(null);
  const show = (text: string) => (e: React.SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ text, top: r.top + r.height / 2, left: r.right + 10 });
  };
  const hide = useCallback(() => setTip(null), []);
  const props = (text: string) =>
    enabled ? { onMouseEnter: show(text), onFocus: show(text), onMouseLeave: hide, onBlur: hide } : {};
  const node =
    enabled && tip ? (
      <div
        role="tooltip"
        style={{ top: tip.top, left: tip.left }}
        className="fixed z-[60] -translate-y-1/2 pointer-events-none whitespace-nowrap rounded-[9px] bg-ra-ink text-ra-on-ink text-[13px] font-medium px-2.5 py-1.5 shadow-[0_6px_18px_rgba(0,18,25,0.18)]"
      >
        {tip.text}
      </div>
    ) : null;
  return { props, node, hide };
}

/* ── Live counts beside Stock, Debts and Market list ────────────────────── */

type Counts = Partial<Record<NonNullable<NavItem["badge"]>, { n: number; tone: "amber" | "red" | "plain"; label: string }>>;

function useCounts(): Counts {
  const b = useBusiness();
  const debts = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  const requests = useLoader(`requests:${b.branch.id}`, () => fetchRequests(b.business.id, b.branch.id));
  const { products, pending } = b;
  const branchId = b.branch.id;

  return useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of products) {
      if (p.is_service || p.is_active === false) continue;
      const st = branchStock(p, branchId);
      if (st <= 0) out++;
      else if (st <= Number(p.reorder_level ?? 5)) low++;
    }
    const owing = debts.data ? overlayDebts(debts.data, pending).filter((d) => d.status !== "settled" && Number(d.balance) > 0).length : 0;
    const needed = requests.data ? overlayRequests(requests.data, pending).filter((r) => r.status === "pending").length : 0;
    const counts: Counts = {};
    if (low + out > 0)
      counts.stock = {
        n: low + out,
        tone: out > 0 ? "red" : "amber",
        label: [out ? `${out} out of stock` : "", low ? `${low} running low` : ""].filter(Boolean).join(", "),
      };
    if (owing > 0) counts.debts = { n: owing, tone: "plain", label: `${owing} unpaid ${owing === 1 ? "debt" : "debts"}` };
    if (needed > 0) counts.requests = { n: needed, tone: "plain", label: `${needed} ${needed === 1 ? "item" : "items"} to buy` };
    return counts;
  }, [products, branchId, pending, debts.data, requests.data]);
}

const TONE = {
  amber: "bg-ra-amber-tint text-ra-amber-text",
  red: "bg-ra-red-tint text-ra-red-text",
  plain: "bg-ra-paper-deep text-ra-graphite",
};
const DOT = { amber: "bg-ra-amber", red: "bg-ra-red", plain: "bg-ra-graphite" };

/* ── The sidebar ────────────────────────────────────────────────────────── */

export default function Sidebar({ session }: { session: LocalSession }) {
  const pathname = usePathname();
  const b = useBusiness();
  const { folded, toggle } = useFolded();
  const tips = useTips(folded);
  const { hide } = tips;
  // Folding moves things under the pointer: drop the tooltip first.
  const fold = useCallback(() => {
    hide();
    toggle();
  }, [hide, toggle]);
  useToggleKey(fold);
  const counts = useCounts();
  const canSell = b.role !== "auditor";

  const groups = SIDEBAR_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (item) =>
        (!item.costs || b.includeCosts) && (!item.owner || b.role === "owner") && (!item.manager || b.role === "owner" || b.role === "manager"),
    ),
  })).filter((g) => g.items.length > 0);

  return (
    <aside
      aria-label="Sidebar"
      className={`hidden lg:flex sticky top-0 z-30 h-dvh shrink-0 flex-col bg-ra-card border-r border-ra-line transition-[width] duration-200 ease-out [--ra-icon-cut:var(--ra-paper-deep)] ${
        folded ? "w-[76px]" : "w-[264px]"
      }`}
    >
      {/* Brand, notifications and the fold button. Folded, the logo is the button that opens it. */}
      {folded ? (
        <div className="shrink-0 pt-4 px-3 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={fold}
            aria-label="Open sidebar"
            aria-keyshortcuts="["
            {...tips.props("Open sidebar  [")}
            className="group w-11 h-11 inline-flex items-center justify-center rounded-[12px] text-ra-graphite hover:bg-ra-wash hover:text-ra-ink"
          >
            <span className="inline-flex group-hover:hidden group-focus-visible:hidden">
              <BrandMark size={30} />
            </span>
            <Icon name="sidebar" size={20} className="hidden group-hover:block group-focus-visible:block" />
          </button>
          <Bell userId={session.userId} active={pathname === "/app/notifications"} tip={tips.props} />
        </div>
      ) : (
        <div className="shrink-0 pt-4 px-4 flex items-center gap-1">
          <Link href="/app" aria-label="Record Am home" className="flex-1 min-w-0 flex items-center gap-2.5 rounded-[12px] px-1.5 py-1">
            <BrandMark size={30} />
            <span className="text-[16.5px] font-semibold tracking-[-0.3px] truncate">Record Am</span>
          </Link>
          <Bell userId={session.userId} active={pathname === "/app/notifications"} tip={tips.props} />
          <button
            type="button"
            onClick={fold}
            aria-label="Fold sidebar"
            aria-keyshortcuts="["
            title="Fold sidebar  ["
            className="w-9 h-9 inline-flex items-center justify-center rounded-[11px] text-ra-graphite hover:bg-ra-wash hover:text-ra-ink"
          >
            <Icon name="sidebar" size={19} />
          </button>
        </div>
      )}

      {/* Business and branch, and the day's main job */}
      <div className={`shrink-0 pt-3.5 pb-2.5 flex flex-col gap-2.5 ${folded ? "px-3 items-center" : "px-4"}`}>
        <BusinessCard folded={folded} tip={tips.props} />
        {canSell ? (
          <Link
            href="/app/sales/new"
            aria-label="New sale"
            className={`inline-flex items-center justify-center gap-2 bg-ra-ink text-ra-on-ink font-semibold hover:opacity-90 transition-opacity ${
              folded ? "w-11 h-11 rounded-[13px]" : "h-10 rounded-[12px] text-[14.5px]"
            }`}
            {...tips.props("New sale")}
          >
            <Icon name="plus" size={folded ? 21 : 18} />
            {folded ? null : "New sale"}
          </Link>
        ) : null}
      </div>

      {/* The menu: the only part that scrolls */}
      <nav
        aria-label="Main"
        onScroll={tips.hide}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain pt-1 pb-2 flex flex-col [mask-image:linear-gradient(to_bottom,transparent,black_10px,black_calc(100%-14px),transparent)] ${
          folded ? "px-3 items-center [scrollbar-width:none]" : "px-3 [scrollbar-width:thin]"
        }`}
      >
        {groups.map((group, gi) => (
          <div key={group.label ?? gi} className={`flex flex-col gap-px ${gi > 0 ? (folded ? "mt-1" : "mt-2.5") : ""} ${folded ? "items-center" : ""}`}>
            {gi > 0 &&
              (folded ? (
                <span aria-hidden className="w-6 h-px bg-ra-line my-1" />
              ) : group.label && group.items.length > 1 ? (
                <p className="px-3 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.7px] text-ra-stone">{group.label}</p>
              ) : null)}
            {group.items.map((item) => {
              const active = isActive(pathname, item.href) || (item.also ?? []).some((h) => isActive(pathname, h));
              const count = item.badge ? counts[item.badge] : undefined;
              const tipText = count ? `${item.label} · ${count.label}` : item.label;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={count ? `${item.label}, ${count.label}` : undefined}
                  {...tips.props(tipText)}
                  className={`group relative shrink-0 flex items-center rounded-[11px] transition-colors ${
                    folded ? "w-11 h-9 justify-center" : "h-9 gap-3 px-3 text-[14.5px]"
                  } ${active ? "bg-ra-paper-deep text-ra-ink font-semibold" : "text-ra-graphite font-medium hover:bg-ra-wash hover:text-ra-ink"}`}
                >
                  {active && !folded ? <span aria-hidden className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-ra-brand" /> : null}
                  <span className="relative inline-flex">
                    <Icon name={active ? item.activeIcon : item.icon} size={folded ? 21 : 19} />
                    {folded && count ? <span aria-hidden className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full ring-2 ring-ra-card ${DOT[count.tone]}`} /> : null}
                  </span>
                  {folded ? null : (
                    <>
                      <span className="flex-1 min-w-0 truncate">{item.label}</span>
                      {count ? (
                        <span aria-hidden className={`min-w-[22px] h-[20px] px-1.5 rounded-full text-[11.5px] font-semibold ra-num inline-flex items-center justify-center ${TONE[count.tone]}`}>
                          {count.n > 99 ? "99+" : count.n}
                        </span>
                      ) : null}
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sync state and the account */}
      <div className={`shrink-0 pt-2 pb-4 border-t border-ra-line-soft flex flex-col gap-1 ${folded ? "px-3 items-center" : "px-3"}`}>
        <SyncLine folded={folded} tip={tips.props} />
        <AccountMenu session={session} folded={folded} tip={tips.props} />
      </div>
      {tips.node}
    </aside>
  );
}

type TipProps = ReturnType<typeof useTips>["props"];

/** Notifications, with the unread count (the phone's Home bell). */
function Bell({ userId, active, tip }: { userId: string; active: boolean; tip: TipProps }) {
  const unread = useNotifications(userId).filter((n) => !n.read).length;
  const label = unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Link
      href="/app/notifications"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      {...tip(label)}
      className={`relative w-9 h-9 inline-flex items-center justify-center rounded-[11px] ${active ? "bg-ra-paper-deep text-ra-ink" : "text-ra-graphite hover:bg-ra-wash hover:text-ra-ink"}`}
    >
      <Icon name="bell" size={19} />
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-ra-red text-white text-[10.5px] font-semibold inline-flex items-center justify-center ra-num">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

/** The business and branch; owners with more than one branch switch here. */
function BusinessCard({ folded, tip }: { folded: boolean; tip: TipProps }) {
  const b = useBusiness();
  const canSwitch = useCanSwitchBranch();
  const [open, setOpen] = useState(false);
  const name = b.business.name || "Your business";
  const label = canSwitch ? `${name}, ${b.branch.name}. Switch branch` : `${name}, ${b.branch.name}`;
  const body = folded ? (
    <BusinessAvatar name={name} logoUrl={b.business.logo_url} size={36} />
  ) : (
    <>
      <BusinessAvatar name={name} logoUrl={b.business.logo_url} size={34} />
      <span className="flex-1 min-w-0 text-left">
        <span className="block text-[14px] font-semibold leading-[18px] truncate">{name}</span>
        <span className="flex items-center gap-1 text-[12.5px] text-ra-stone leading-[17px] truncate">
          <Icon name="map-pin" size={12} className="shrink-0" />
          <span className="truncate">{b.branch.name || "Main branch"}</span>
        </span>
      </span>
      {canSwitch ? <Icon name="chevrons-up-down" size={16} className="text-ra-stone shrink-0" /> : null}
    </>
  );
  const cls = folded
    ? "rounded-[12px] p-0.5 hover:opacity-85"
    : "w-full flex items-center gap-2.5 rounded-[14px] bg-ra-paper-deep px-2.5 py-2";
  return (
    <>
      {canSwitch ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={label} {...tip(`${name} · ${b.branch.name} · switch branch`)} className={`${cls} ${folded ? "" : "hover:bg-ra-line-soft transition-colors"}`}>
          {body}
        </button>
      ) : (
        <div {...tip(`${name} · ${b.branch.name}`)} className={cls}>
          {body}
          {folded ? <span className="sr-only">{label}</span> : null}
        </div>
      )}
      {open && <BranchSwitcherSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** One quiet line while all is synced; amber or red when records wait or were refused. */
function SyncLine({ folded, tip }: { folded: boolean; tip: TipProps }) {
  const { items, syncing } = useOutbox();
  const { waiting, failed } = outboxCounts(items);
  const text = failed
    ? `${failed} ${failed === 1 ? "record needs" : "records need"} attention`
    : waiting
      ? `${waiting} waiting to sync`
      : "Everything is synced";
  const tone = failed ? "text-ra-red-text" : waiting ? "text-ra-amber-text" : "text-ra-stone";
  const icon = failed ? "alert-triangle" : waiting ? "refresh-cw" : "check-circle";
  return (
    <Link
      href="/app/sync"
      aria-label={text}
      {...tip(text)}
      className={`flex items-center rounded-[11px] hover:bg-ra-wash ${tone} ${folded ? "w-11 h-9 justify-center" : "h-8 gap-2 px-3 text-[13px] font-medium"}`}
    >
      <Icon name={icon} size={folded ? 18 : 15} className={waiting && syncing && !failed ? "animate-spin" : ""} />
      {folded ? null : <span className="truncate">{text}</span>}
    </Link>
  );
}

/** The person signed in; opens a small menu with the profile, appearance, install and sign out. */
function AccountMenu({ session, folded, tip }: { session: LocalSession; folded: boolean; tip: TipProps }) {
  const b = useBusiness();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const wrap = useRef<HTMLDivElement>(null);
  const install = useInstallAction();
  const name = session.fullName || "Your account";
  const role = ROLE_LABEL[b.role] ?? "";

  // Closes on a click elsewhere, on Escape and on going to another screen.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const avatar = (
    <span className="w-8 h-8 shrink-0 rounded-full bg-ra-brand-tint text-ra-brand-text text-[12.5px] font-semibold inline-flex items-center justify-center">
      {initials(session)}
    </span>
  );
  const row = "w-full flex items-center gap-2.5 h-9 px-2.5 rounded-[10px] text-[14px] font-medium text-ra-ink hover:bg-ra-wash";

  return (
    <div ref={wrap} className={`relative ${folded ? "" : "w-full"}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name}, account menu`}
        onClick={() => setOpen((o) => !o)}
        {...(open ? {} : tip(name))}
        className={`flex items-center rounded-[12px] transition-colors ${open ? "bg-ra-paper-deep" : "hover:bg-ra-wash"} ${
          folded ? "p-1.5" : "w-full gap-2.5 p-1.5 pr-2 text-left"
        }`}
      >
        {avatar}
        {folded ? null : (
          <>
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] font-semibold leading-[17px] truncate">{name}</span>
              <span className="block text-[12px] text-ra-stone leading-[16px] truncate">{role}</span>
            </span>
            <Icon name="chevrons-up-down" size={16} className="text-ra-stone shrink-0" />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          className={`absolute z-40 w-[264px] rounded-[16px] bg-ra-card border border-ra-line shadow-[0_12px_32px_rgba(0,18,25,0.16)] p-1.5 ${
            folded ? "left-[calc(100%+12px)] bottom-0" : "left-0 bottom-[calc(100%+8px)]"
          }`}
        >
          <div className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5">
            {avatar}
            <div className="min-w-0">
              <p className="text-[14px] font-semibold truncate">{name}</p>
              <p className="text-[12.5px] text-ra-stone truncate">{session.email}</p>
            </div>
          </div>
          <div className="h-px bg-ra-line-soft my-1" />
          <Link role="menuitem" href="/app/profile" onClick={close} className={row}>
            <Icon name="user" size={17} className="text-ra-graphite" /> My profile
          </Link>
          {install.installed ? null : (
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                close();
                void install.run();
              }}
              className={row}
            >
              <Icon name="download" size={17} className="text-ra-graphite" /> Install app
            </button>
          )}
          {session.isAdmin ? (
            <a role="menuitem" href="/admin" className={row}>
              <Icon name="globe" size={17} className="text-ra-graphite" /> Web access
            </a>
          ) : null}
          <div className="h-px bg-ra-line-soft my-1" />
          <div className="px-2.5 pt-1.5 pb-2">
            <p className="text-[12px] font-medium text-ra-stone mb-1.5">Appearance</p>
            <ThemeSwitch />
          </div>
          <div className="h-px bg-ra-line-soft my-1" />
          <SignOutButton showIcon className={`${row} text-ra-red-text disabled:opacity-50 [&_svg]:w-[17px] [&_svg]:h-[17px]`} />
        </div>
      )}
      {install.help && <InstallSheet kind={install.help} onClose={install.closeHelp} />}
    </div>
  );
}
