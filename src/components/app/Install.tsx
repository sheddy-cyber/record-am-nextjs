"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Icon from "@/components/ra/Icon";
import BrandMark from "@/components/ra/BrandMark";
import { Button } from "@/components/ra/ui";
import { installHelp, promptInstall, usePwa, type InstallHelp } from "@/lib/client/pwa";

const DISMISS_KEY = "recordam.install-card-dismissed";

const HELP: Record<InstallHelp, { title: string; steps: React.ReactNode[] }> = {
  ios: {
    title: "Add Record Am to your Home Screen",
    steps: [
      <>
        Open this page in <strong>Safari</strong> (on iPhone and iPad, installing works from Safari).
      </>,
      <>
        Tap the <strong>Share</strong> button <Icon name="share" size={16} className="inline -mt-1" /> at the bottom (or top) of the screen.
      </>,
      <>
        Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
      </>,
    ],
  },
  "safari-mac": {
    title: "Add Record Am to your Dock",
    steps: [
      <>
        In the menu bar, choose <strong>File</strong> → <strong>Add to Dock</strong> (Safari 17 or later).
      </>,
      <>Record Am opens from the Dock in its own window, like any app.</>,
    ],
  },
  firefox: {
    title: "Install Record Am",
    steps: [
      <>Firefox on computers can&apos;t install web apps. Open this page in Chrome or Edge to install it.</>,
      <>
        On Android Firefox, open the menu <strong>⋮</strong> and choose <strong>Install</strong> or <strong>Add to Home screen</strong>.
      </>,
    ],
  },
  samsung: {
    title: "Install Record Am",
    steps: [
      <>
        Tap the menu <strong>☰</strong> at the bottom right.
      </>,
      <>
        Choose <strong>Add page to</strong> → <strong>Apps screen</strong> (or <strong>Home screen</strong>).
      </>,
    ],
  },
  other: {
    title: "Install Record Am",
    steps: [
      <>
        Look for the <strong>Install</strong> icon at the right of the address bar, or open the browser menu <strong>⋮</strong>.
      </>,
      <>
        Choose <strong>Install Record Am</strong> (Chrome, Edge) or <strong>Add to Home screen</strong> (Android).
      </>,
    ],
  },
};

export function useInstallAction() {
  const { installEvent, installed } = usePwa();
  const [help, setHelp] = useState<InstallHelp | null>(null);
  const run = async () => {
    if (installEvent) {
      await promptInstall();
      return;
    }
    setHelp(installHelp());
  };
  return { installed, canPrompt: Boolean(installEvent), run, help, closeHelp: () => setHelp(null) };
}

/** Sidebar / More page entry. */
export function InstallButton({ compact }: { compact?: boolean }) {
  const { installed, run, help, closeHelp } = useInstallAction();
  if (installed) return null;
  return (
    <>
      <Button variant={compact ? "tinted" : "secondary"} size={compact ? "sm" : "md"} icon="download" full onClick={run}>
        Install app
      </Button>
      {help && <InstallSheet kind={help} onClose={closeHelp} />}
    </>
  );
}

const subscribeStorage = (l: () => void) => {
  window.addEventListener("storage", l);
  return () => window.removeEventListener("storage", l);
};

/** A dismissible card on Home. */
export function InstallCard() {
  const { installed, canPrompt, run, help, closeHelp } = useInstallAction();
  const dismissedStored = useSyncExternalStore(
    subscribeStorage,
    () => localStorage.getItem(DISMISS_KEY) === "1",
    () => true,
  );
  const [dismissed, setDismissed] = useState(false);
  if (installed || dismissed || dismissedStored) return null;
  return (
    <section className="rounded-[22px] bg-ra-hero text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
      <BrandMark size={48} />
      <div className="flex-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.2px]">Install Record Am on this device</h2>
        <p className="text-[14px] leading-[19px] text-white/70 mt-1">
          Open it from your {canPrompt ? "desktop, taskbar or home screen" : "home screen or dock"} in its own window, even without internet.
        </p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={run}
          className="inline-flex items-center gap-2 min-h-11 px-5 rounded-[14px] bg-white text-[#001219] text-[15px] font-semibold active:scale-[0.97] transition-transform"
        >
          <Icon name="download" size={18} />
          {canPrompt ? "Install" : "How to install"}
        </button>
        <button
          type="button"
          aria-label="Not now"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, "1");
            setDismissed(true);
          }}
          className="w-11 h-11 inline-flex items-center justify-center rounded-[14px] text-white/70 hover:text-white hover:bg-white/10"
        >
          <Icon name="x" size={20} />
        </button>
      </div>
      {help && <InstallSheet kind={help} onClose={closeHelp} />}
    </section>
  );
}

export function InstallSheet({ kind, onClose }: { kind: InstallHelp; onClose: () => void }) {
  const h = HELP[kind];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center text-ra-ink" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ra-scrim" onClick={onClose} />
      <div className="relative w-full sm:max-w-[440px] bg-ra-card rounded-t-[28px] sm:rounded-[28px] p-6 pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_8px_24px_rgba(0,18,25,0.1)]">
        <div className="sm:hidden mx-auto -mt-2 mb-4 w-10 h-1 rounded-full bg-ra-line-strong" />
        <div className="flex items-start justify-between gap-4">
          <h2 id="install-title" className="text-[20px] font-semibold tracking-[-0.3px]">
            {h.title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 -mr-2 -mt-1 inline-flex items-center justify-center rounded-[10px] text-ra-stone hover:text-ra-ink">
            <Icon name="x" size={20} />
          </button>
        </div>
        <ol className="mt-5 flex flex-col gap-4">
          {h.steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-[21px] text-ra-graphite">
              <span className="w-7 h-7 shrink-0 rounded-full bg-ra-brand-tint text-ra-brand-text text-[13px] font-semibold inline-flex items-center justify-center ra-num">
                {i + 1}
              </span>
              <span className="pt-[3px] [&_strong]:font-semibold [&_strong]:text-ra-ink">{step}</span>
            </li>
          ))}
        </ol>
        <Button full size="lg" className="mt-7" onClick={onClose}>
          Got it
        </Button>
      </div>
    </div>
  );
}
