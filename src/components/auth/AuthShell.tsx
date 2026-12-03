import Link from "next/link";
import BrandMark from "@/components/ra/BrandMark";

/**
 * Web version of the phone app's AuthScaffold: the mark, a large title, one
 * short sentence, the form and a footer line. On wide screens a quiet hero
 * panel with the app's tagline sits beside it.
 */
export default function AuthShell({
  title,
  subtitle,
  notice,
  children,
  footer,
}: {
  title: string;
  subtitle?: React.ReactNode;
  notice?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(380px,5fr)_7fr]">
      <aside className="hidden lg:flex flex-col justify-between bg-ra-hero text-white p-12 xl:p-16">
        <Link href="/" className="inline-flex items-center gap-3 w-fit">
          <BrandMark size={40} />
          <span className="text-[19px] font-semibold tracking-[-0.3px]">Record Am</span>
        </Link>
        <div className="max-w-[420px]">
          <p className="text-[40px] leading-[46px] font-semibold tracking-[-1.3px]">
            Every sale, every naira, accounted for<span className="text-[#EE9B00]">.</span>
          </p>
          <p className="text-[16px] leading-[23px] text-white/70 mt-5">
            The web version of the Record Am app. Same account, same records, on your computer or phone browser.
          </p>
        </div>
        <p className="text-[13px] text-white/50">Invite-only while in testing.</p>
      </aside>

      <main className="flex flex-col px-6 sm:px-10 pt-[max(20px,env(safe-area-inset-top))] pb-8 lg:justify-center">
        <div className="w-full max-w-[420px] mx-auto lg:mx-0 lg:ml-[max(40px,10%)] flex-1 lg:flex-none flex flex-col">
          <div className="mt-5 mb-7">
            <Link href="/" className="lg:hidden inline-block mb-7" aria-label="Record Am home">
              <BrandMark size={52} />
            </Link>
            <h1 className="text-[30px] leading-[36px] font-semibold tracking-[-0.9px] text-ra-ink">{title}</h1>
            {subtitle ? <div className="text-[16px] leading-[23px] text-ra-graphite mt-2.5">{subtitle}</div> : null}
            {notice ? <div className="mt-[18px]">{notice}</div> : null}
          </div>
          <div className="flex-1 lg:flex-none">{children}</div>
          {footer ? <div className="mt-7 text-center lg:text-left">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}

/** "New to Record Am? Create an account" footer line, as in the app. */
export function AuthFooterLink({ prompt, action, href }: { prompt: string; action: string; href: string }) {
  return (
    <p className="text-[14.5px] text-ra-stone">
      {prompt}{" "}
      <Link href={href} className="font-semibold text-ra-ink hover:opacity-70">
        {action}
      </Link>
    </p>
  );
}

/** Inline accent link (e.g. "Forgot password?"). */
export function AccentLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-[14px] font-medium text-ra-brand-text hover:opacity-70">
      {children}
    </Link>
  );
}
