"use client";

import { BackHeader } from "@/components/app/Page";
import BrandMark from "@/components/ra/BrandMark";
import Icon, { type IconName } from "@/components/ra/Icon";

// Same version as the phone app (constants APP_VERSION).
const APP_VERSION = "1.0.0";

const FEATURES: { icon: IconName; title: string; desc: string }[] = [
  { icon: "package", title: "Inventory & Stock", desc: "Track stock levels, record restocks, and get early low-stock alerts." },
  { icon: "shopping-cart", title: "Sales Recording", desc: "Record cash, transfer, and POS sales with discounts and receipts." },
  { icon: "credit-card", title: "Debt Management", desc: "Keep tabs on customer debts, partial payments, and settlements." },
  { icon: "bar-chart-2", title: "Daily Balance & Insights", desc: "Understand daily cashflow, total revenue, expenses, and net profit." },
  { icon: "truck", title: "Supplier Purchases", desc: "Log supplier orders, goods received, and pending payables in one place." },
  { icon: "wifi-off", title: "Offline-First Sync", desc: "Works seamlessly without internet. Your records sync automatically when back online." },
];

const Kicker = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <p className={`text-[12px] font-bold tracking-[1px] text-ra-brand-text ${className}`}>{children}</p>
);

/** The phone's About Record Am screen. */
export default function AboutPage() {
  return (
    <div className="max-w-[620px]">
      <BackHeader href="/app/more" title="About Record Am" />

      <div className="flex flex-col items-center text-center pt-4 mb-8">
        <BrandMark size={80} className="mb-4" />
        <p className="text-[30px] font-semibold tracking-[-1px]">Record Am</p>
        <p className="text-[14px] font-medium text-ra-stone mt-1.5">
          Sales, stocks, expenses? <em>Record am</em>.
        </p>
        <span className="mt-3.5 rounded-full bg-ra-hero text-white px-3.5 py-[5px] text-[12px] font-bold">Version {APP_VERSION}</span>
      </div>

      <div className="h-px bg-ra-line-soft mb-8" />

      <section className="mb-9">
        <Kicker className="mb-2">Our purpose</Kicker>
        <p className="text-[15px] leading-[25px]">
          <em>Record Am</em> is a modern business recording app built specifically for everyday Nigerian trade. It helps you manage stock, record sales, track debts, log expenses, and close each
          business day with total clarity.
        </p>
      </section>

      <Kicker className="mb-5">What it helps you do</Kicker>
      <ul className="mb-9">
        {FEATURES.map((f) => (
          <li key={f.title} className="flex items-start gap-4 pb-5 mb-5 border-b border-ra-line last:border-0 last:pb-0 last:mb-0">
            <span className="w-10 h-10 mt-0.5 rounded-[12px] bg-ra-accent-wash text-ra-ink inline-flex items-center justify-center shrink-0">
              <Icon name={f.icon} size={20} />
            </span>
            <span>
              <span className="block text-[15px] font-bold mb-1">{f.title}</span>
              <span className="block text-[14px] leading-[20px] text-ra-stone">{f.desc}</span>
            </span>
          </li>
        ))}
      </ul>

      <Kicker className="mb-3">Created by</Kicker>
      <a
        href="https://krisshedrach.dev"
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-3 rounded-[18px] bg-ra-card border border-ra-line px-4 py-3 mb-9 hover:bg-ra-wash"
      >
        <span className="w-9 h-9 rounded-full bg-ra-brand-tint text-ra-brand-text text-[14px] font-semibold inline-flex items-center justify-center">KS</span>
        <span className="flex-1">
          <span className="block text-[15px] font-medium">Kris Shedrach</span>
          <span className="block text-[12.5px] text-ra-stone">krisshedrach.dev</span>
        </span>
        <Icon name="chevron-right" size={16} className="text-ra-pebble" />
      </a>

      <div className="flex flex-col items-center text-center pt-6 border-t border-ra-line-soft">
        <p className="text-[13px] leading-[20px] text-ra-stone">Designed for sharp record keeping, without the bookkeeping noise.</p>
        <p className="text-[12px] font-medium text-ra-stone mt-2">© {new Date().getFullYear()} Record Am</p>
      </div>
    </div>
  );
}
