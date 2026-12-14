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

