import Link from "next/link";
import Icon, { type IconName } from "@/components/ra/Icon";

/** Screen header, as on the app: optional overline, large title, one line under it. */
export function PageHeader({
  overline,
  title,
  subtitle,
  actions,
}: {
  overline?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {overline ? <p className="text-[13px] font-medium text-ra-stone mb-1.5">{overline}</p> : null}
        <h1 className="text-[30px] leading-[36px] lg:text-[34px] lg:leading-[40px] font-semibold tracking-[-0.9px] lg:tracking-[-1.1px]">{title}</h1>
        {subtitle ? <p className="text-[16px] leading-[23px] text-ra-graphite mt-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex gap-2">{actions}</div> : null}
    </header>
  );
}

/** A sub-screen's header: back arrow, title, one line under it and actions on the right. */
export function BackHeader({ href, onBack, title, subtitle, actions }: { href: string; onBack?: () => void; title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  const back = "w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash shrink-0";
  return (
    <div className="flex items-center gap-3 mb-6">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label="Back" className={back}>
          <Icon name="arrow-left" size={22} />
        </button>
      ) : (
        <Link href={href} aria-label="Back" className={back}>
          <Icon name="arrow-left" size={22} />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-[28px] lg:text-[32px] leading-[1.15] font-semibold tracking-[-0.9px] truncate">{title}</h1>
        {subtitle ? <p className="text-[15px] text-ra-graphite truncate">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex gap-2 shrink-0">{actions}</div> : null}
    </div>
  );
}

/** Quiet placeholder for screens still being built. */
export function EmptyState({ icon, title, body }: { icon: IconName; title: string; body: React.ReactNode }) {
  return (
    <section className="rounded-[22px] bg-ra-paper-deep px-6 py-10 sm:py-14 text-center">
      <span className="w-14 h-14 rounded-[18px] bg-ra-card text-ra-brand-text inline-flex items-center justify-center mb-5">
        <Icon name={icon} size={26} />
      </span>
      <h2 className="text-[20px] font-semibold tracking-[-0.3px]">{title}</h2>
      <p className="text-[15px] leading-[21px] text-ra-graphite mt-2 max-w-[420px] mx-auto">{body}</p>
    </section>
  );
}

/**
 * Desktop-first split: the work on the left, context on the right (a
 * summary, what you're about to save, what was just added). On phones the
 * side panel stacks: above the work when it's a summary, else below.
 */
export function TwoColumn({
  children,
  aside,
  asideFirst = false,
  width = 360,
  className = "",
}: {
  children: React.ReactNode;
  aside: React.ReactNode;
  /** Phones: show the side panel before the main column. */
  asideFirst?: boolean;
  /** Side panel width on wide screens, in pixels. */
  width?: 320 | 360 | 400;
  className?: string;
}) {
  const cols = width === 320 ? "xl:grid-cols-[minmax(0,1fr)_320px]" : width === 400 ? "xl:grid-cols-[minmax(0,1fr)_400px]" : "xl:grid-cols-[minmax(0,1fr)_360px]";
  return (
    <div className={`flex flex-col gap-6 xl:grid ${cols} xl:gap-8 xl:items-start ${className}`}>
      <div className={`min-w-0 ${asideFirst ? "order-2 xl:order-none" : ""}`}>{children}</div>
      {/* Sticky beside a long list; scrolls on its own when taller than the window. */}
      <aside
        className={`min-w-0 xl:sticky xl:top-8 xl:max-h-[calc(100dvh-64px)] xl:overflow-y-auto xl:overscroll-contain [scrollbar-width:thin] flex flex-col gap-4 ${asideFirst ? "order-1 xl:order-none" : ""}`}
      >
        {aside}
      </aside>
    </div>
  );
}

/** A titled card for a side panel. */
export function Panel({ title, children, className = "" }: { title?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[20px] bg-ra-card border border-ra-line p-4 ${className}`}>
      {title ? <h2 className="text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone mb-3">{title}</h2> : null}
      {children}
    </section>
  );
}
