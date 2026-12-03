import Image from "next/image";
import Link from "next/link";

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-surface to-surface-dim/60">
      <header className="px-6 h-20 flex items-center max-w-6xl w-full mx-auto">
        <Link href="/" className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-warm border border-[#dde8f0] flex items-center justify-center p-1.5">
            <Image src="/logo.png" alt="" width={26} height={26} className="object-contain" />
          </span>
          <span className="text-ink font-bold text-[20px] tracking-tight">Record Am</span>
        </Link>
      </header>
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md">
          <div className="bg-card rounded-3xl border border-border shadow-[0_20px_50px_-20px_rgba(0,78,137,0.25)] p-6 sm:p-9">
            <h1 className="text-[26px] sm:text-[30px] font-black text-ink tracking-tight leading-tight">{title}</h1>
            {subtitle && <div className="text-muted text-[15px] mt-2 leading-relaxed">{subtitle}</div>}
            <div className="mt-7">{children}</div>
          </div>
          {footer && <div className="mt-6 text-center text-[14px] text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
