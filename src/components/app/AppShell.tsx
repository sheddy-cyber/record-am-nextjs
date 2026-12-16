"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import BrandMark from "@/components/ra/BrandMark";
import Icon from "@/components/ra/Icon";
import { Button } from "@/components/ra/ui";
import { useOnline } from "@/components/ra/useOnline";
import SignOutButton from "@/components/auth/SignOutButton";
import { clearLocalData, finishPendingSignOut } from "@/lib/client/clearLocalData";
import { OFFLINE_GRACE_MS, readLocalSession, verifySession, type LocalSession } from "@/lib/client/session";
import { registerServiceWorker } from "@/lib/client/pwa";
import { AppSessionContext, initials } from "./AppSession";
import { SIDEBAR, TABS, isActive, moreOwns } from "./nav";
import ThemeSwitch from "./ThemeSwitch";
import { InstallButton } from "./Install";
import UpdateToast from "./UpdateToast";
import { Toaster } from "./Toast";
import AlertChecks from "./AlertChecks";
import { useNotifications } from "@/lib/client/notifications";
import { BusinessProvider, useBusiness } from "./Business";
import { AUTH_LOST_EVENT } from "@/lib/client/db";
import { SavedOfflineToast, SyncBanner, SyncChip } from "./SyncStatus";

type Phase = "checking" | "ready" | "offline-signed-out" | "locked";
const RECHECK_MS = 5 * 60 * 1000;

/**
 * Opens the app only for an approved account, online or off:
 * - online, the server is asked on load, on reconnect, on return to the tab
 *   and every five minutes; signed out or blocked → local data is wiped and
 *   the person leaves the app;
 * - offline, the app opens only for the account last confirmed on this
 *   device, and only within 7 days of that confirmation.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const online = useOnline();
  const [phase, setPhase] = useState<Phase>("checking");
  const [session, setSession] = useState<LocalSession | null>(null);

  const check = useCallback(async () => {
    // A sign-out made offline is finished before anything else is shown.
    const pending = await finishPendingSignOut();
    if (pending === "done") {
      window.location.replace("/login");
      return;
    }
    if (pending === "failed") {
      setSession(null);
      setPhase("offline-signed-out");
      return;
    }
    const result = await verifySession();
    if (result.kind === "approved") {
      setSession(result.session);
      setPhase("ready");
      // Only an account the server just approved gets the app kept for offline use.
      registerServiceWorker();
      return;
    }
    if (result.kind === "signed-out" || result.kind === "blocked") {
      const to = result.kind === "signed-out" ? "/login" : "/access";
      // An expired sign-in keeps unsynced records for the next sign-in; removed access deletes everything.
      await clearLocalData(to, { keepOutbox: result.kind === "signed-out" });
      window.location.replace(to);
      return;
    }
    // Server unreachable: fall back to this device's last confirmation.
    const local = readLocalSession();
    if (!local) setPhase("offline-signed-out");
    else if (Date.now() - local.verifiedAt > OFFLINE_GRACE_MS) setPhase("locked");
    else {
      setSession(local);
      setPhase("ready");
      registerServiceWorker();
    }
  }, []);

  useEffect(() => {
    // Show the app straight away for a recently confirmed account; the server check runs alongside.
    const local = readLocalSession();
    const signOutPending = localStorage.getItem("recordam.signout-pending") === "1";
    if (local && !signOutPending && Date.now() - local.verifiedAt <= OFFLINE_GRACE_MS) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSession(local);
      setPhase("ready");
    }
    void check();

    const onVisible = () => document.visibilityState === "visible" && void check();
    window.addEventListener("online", check);
    // The data proxy said signed out / no access: confirm and leave if so.
    window.addEventListener(AUTH_LOST_EVENT, check);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, RECHECK_MS);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("record-am");
      channel.onmessage = (e) => {
        if (e.data?.type !== "signed-out") return;
        const to = e.data.to;
        window.location.replace(to === "/access" || to === "/app" ? to : "/login");
      };
    } catch {
      /* older browsers: the periodic check still catches sign-outs */
    }
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener(AUTH_LOST_EVENT, check);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
      channel?.close();
    };
  }, [check]);

  if (phase === "checking") return <Splash />;
  if (phase === "offline-signed-out")
    return (
      <Blocker
        icon="wifi-off"
        title="You're offline"
        body="Connect to the internet and sign in to use Record Am on this device."
        onRetry={check}
      />
    );
  if (phase === "locked" || !session)
    return (
      <Blocker
        icon="lock"
        title="Connect to keep going"
        body="For your security, Record Am checks your account at least once a week. Connect to the internet to continue; nothing on this device is lost."
        onRetry={check}
      />
    );

  return (
    <AppSessionContext.Provider value={{ session, online }}>
      <BusinessProvider>
      <div className="min-h-dvh lg:flex">
        <Sidebar session={session} />
        <div className="flex-1 min-w-0">
          <div className="sticky top-0 z-20">
            <ConnectionBanner online={online} />
            <SyncBanner online={online} />
          </div>
          <main className="mx-auto w-full max-w-[1240px] 2xl:max-w-[1320px] px-5 sm:px-8 lg:px-12 pt-[max(20px,env(safe-area-inset-top))] lg:pt-10 pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-14">
            {children}
          </main>
        </div>
        <TabBar />
        <UpdateToast />
        <SavedOfflineToast />
        <Toaster />
        <AlertChecks />
      </div>
      </BusinessProvider>
    </AppSessionContext.Provider>
  );
}

function Sidebar({ session }: { session: LocalSession }) {
  const pathname = usePathname();
  const { includeCosts, role } = useBusiness();
  return (
    // Three parts: the brand and business stay at the top, the profile card
    // stays at the bottom, and only the menu between them scrolls.
    <aside className="hidden lg:flex sticky top-0 h-dvh w-[264px] shrink-0 flex-col bg-ra-card border-r border-ra-line [--ra-icon-cut:var(--ra-paper-deep)]">
      <div className="shrink-0 px-4 pt-6">
        <div className="flex items-center gap-2 px-2 mb-6">
          <Link href="/app" className="flex-1 min-w-0 flex items-center gap-3">
            <BrandMark size={34} />
            <span className="text-[17px] font-semibold tracking-[-0.3px]">Record Am</span>
          </Link>
          <SidebarBell userId={session.userId} active={pathname === "/app/notifications"} />
        </div>
        <BusinessBadge className="mb-3" />
      </div>
      <nav
        aria-label="Main"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin] px-4 py-2 flex flex-col gap-1 [mask-image:linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-16px),transparent)]"
      >
        {SIDEBAR.filter((item) => (!item.costs || includeCosts) && (!item.owner || role === "owner")).map((item) => {
          const active = isActive(pathname, item.href) || (item.also ?? []).some((h) => isActive(pathname, h));
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`shrink-0 flex items-center gap-3 h-11 px-3 rounded-[12px] text-[15px] font-medium transition-colors ${
                active ? "bg-ra-paper-deep text-ra-ink" : "text-ra-graphite hover:bg-ra-wash hover:text-ra-ink"
              }`}
            >
              <Icon name={active ? item.activeIcon : item.icon} size={21} />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="shrink-0 px-4 pt-3 pb-6 flex flex-col gap-3 border-t border-ra-line-soft">
        <SyncChip />
        <InstallButton compact />
        <div className="rounded-[18px] bg-ra-paper-deep p-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-ra-brand-tint text-ra-brand-text text-[13px] font-semibold inline-flex items-center justify-center">
              {initials(session)}
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium truncate">{session.fullName || "Your account"}</p>
              <p className="text-[12.5px] text-ra-stone truncate">{session.email}</p>
            </div>
          </div>
          <div className="mt-3">
            <ThemeSwitch />
          </div>
          <div className="mt-3 flex items-center justify-between">
            {session.isAdmin ? (
              <a href="/admin" className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ra-brand-text hover:opacity-70">
                <Icon name="shield" size={16} /> Admin
              </a>
            ) : (
              <span />
            )}
            <SignOutButton className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ra-graphite hover:text-ra-ink disabled:opacity-50" />
          </div>
        </div>
      </div>
    </aside>
  );
}

function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-ra-card border-t border-ra-line-strong pt-1.5 pb-[env(safe-area-inset-bottom)] flex"
    >
      {TABS.map((tab) => {
        const active = tab.href === "/app/more" ? moreOwns(pathname) : isActive(pathname, tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`flex-1 h-[50px] flex flex-col items-center justify-center ${active ? "text-ra-ink" : "text-ra-stone"}`}
          >
            <Icon name={active ? tab.activeIcon : tab.icon} size={24} />
            <span className="text-[10.5px] font-medium tracking-[0.1px] mt-[3px]">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function ConnectionBanner({ online }: { online: boolean }) {
  const [backOnline, setBackOnline] = useState(false);
  // A ref, not state: changing it mustn't re-run the effect, whose clean-up would cancel the timer
  // that hides "Back online" and leave it showing for good.
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setBackOnline(true);
    const t = setTimeout(() => setBackOnline(false), 3000);
    return () => clearTimeout(t);
  }, [online]);

  if (!online)
    return (
      <div role="status" className="bg-ra-amber-tint text-ra-amber-text border-b border-ra-amber-border">
        <p className="mx-auto max-w-[1240px] 2xl:max-w-[1320px] px-5 sm:px-8 lg:px-12 py-2.5 pt-[max(10px,env(safe-area-inset-top))] flex items-center gap-2 text-[14px]">
          <Icon name="wifi-off" size={17} />
          <span>
            <strong className="font-semibold">You&apos;re offline.</strong>{" "}You can keep recording; it syncs when you&apos;re back.
          </span>
        </p>
      </div>
    );
  if (backOnline)
    return (
      <div role="status" className="bg-ra-green-tint text-ra-green-text border-b border-ra-green-border">
        <p className="mx-auto max-w-[1240px] 2xl:max-w-[1320px] px-5 sm:px-8 lg:px-12 py-2.5 pt-[max(10px,env(safe-area-inset-top))] flex items-center gap-2 text-[14px] font-medium">
          <Icon name="wifi" size={17} /> Back online
        </p>
      </div>
    );
  return null;
}

function Splash() {
  return (
    <div className="min-h-dvh flex items-center justify-center" aria-busy="true" aria-label="Opening Record Am">
      <div className="animate-pulse">
        <BrandMark size={64} />
      </div>
    </div>
  );
}

function Blocker({ icon, title, body, onRetry }: { icon: "wifi-off" | "lock"; title: string; body: string; onRetry: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="min-h-dvh flex items-center justify-center px-6">
      <div className="max-w-[380px] w-full">
        <span className="w-14 h-14 rounded-[18px] bg-ra-paper-deep text-ra-ink inline-flex items-center justify-center mb-6">
          <Icon name={icon} size={26} />
        </span>
        <h1 className="text-[30px] leading-[36px] font-semibold tracking-[-0.9px]">{title}</h1>
        <p className="text-[16px] leading-[23px] text-ra-graphite mt-2.5 mb-8">{body}</p>
        <Button
          size="lg"
          full
          loading={busy}
          icon="refresh-cw"
          onClick={async () => {
            setBusy(true);
            await onRetry();
            setBusy(false);
          }}
        >
          Try again
        </Button>
      </div>
    </div>
  );
}

/** Business name, and the branch switcher for owners with more than one branch. */
export function BusinessBadge({ className = "mb-6" }: { className?: string }) {
  const b = useBusiness();
  return (
    <div className={`rounded-[14px] bg-ra-paper-deep px-3 py-2.5 ${className}`}>
      <p className="text-[14px] font-semibold truncate">{b.business.name}</p>
      {b.branches.length > 1 ? (
        <label className="block mt-1">
          <span className="sr-only">Branch</span>
          <select
            value={b.branch.id}
            onChange={(e) => b.switchBranch(e.target.value)}
            className="w-full bg-transparent text-[13px] text-ra-graphite outline-none cursor-pointer"
          >
            {b.branches.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name}
                {br.is_main ? " (main)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-[13px] text-ra-stone truncate">{b.branch.name}</p>
      )}
    </div>
  );
}

/** Notifications from the sidebar, with the unread count (the phone's Home bell). */
function SidebarBell({ userId, active }: { userId: string; active: boolean }) {
  const unread = useNotifications(userId).filter((n) => !n.read).length;
  return (
    <Link
      href="/app/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      aria-current={active ? "page" : undefined}
      className={`relative w-9 h-9 inline-flex items-center justify-center rounded-[11px] ${active ? "bg-ra-paper-deep" : "hover:bg-ra-wash"}`}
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
