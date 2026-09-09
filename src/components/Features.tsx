"use client";

import { useState } from "react";

export default function Features() {
  return (
    <section id="features" className="py-28 bg-card border-b border-border">
      <div className="max-w-6xl mx-auto px-6">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16 pb-8 border-b border-border">
          <div className="max-w-xl">
            <span className="text-accent text-[11px] font-black uppercase tracking-[0.2em] block mb-3">
              KEY FEATURES &amp; CAPABILITIES
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-black text-ink leading-[1.08] tracking-tight">
              Built for retail reality, not Silicon Valley theory.
            </h2>
          </div>
          <p className="text-muted text-[15px] sm:text-[16px] max-w-sm mt-4 md:mt-0 font-normal leading-relaxed">
            Record Am is packed with specialized tools designed around the actual rhythm of open-market trade and busy storefront counters.
          </p>
        </div>

        {/* Feature Cards Grid with Interactive Cursor Spotlight */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((f, i) => (
            <FeatureCard key={i} feature={f} index={i} />
          ))}
        </div>

        {/* Additional Capabilities Note */}
        <div className="mt-12 pt-8 border-t border-border/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[13px] text-muted">
          <div className="flex items-center gap-2 font-medium">
            <span className="w-2 h-2 rounded-full bg-accent animate-pulse"></span>
            <span>Plus supplier directories, purchase logs, multi-branch support, thermal reports, and automated daily audits.</span>
          </div>
          <a
            href="#download"
            className="text-accent font-bold hover:underline inline-flex items-center gap-1 flex-shrink-0 transition-transform hover:translate-x-1"
          >
            Download app to explore all features →
          </a>
        </div>
      </div>
    </section>
  );
}

function FeatureCard({
  feature: f,
  index,
}: {
  feature: (typeof features)[number];
  index: number;
}) {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="group relative bg-surface hover:bg-white border border-border hover:border-accent/40 rounded-3xl p-7 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_16px_36px_-10px_rgba(0,78,137,0.12)] flex flex-col justify-between overflow-hidden"
    >
      {/* Interactive Cursor Spotlight Gradient */}
      <div
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background: isHovered
            ? `radial-gradient(350px circle at ${mousePos.x}px ${mousePos.y}px, rgba(255, 107, 53, 0.08), transparent 75%)`
            : "none",
        }}
      />

      <div className="relative z-10">
        {/* Top Row: Category tag + Icon badge */}
        <div className="flex items-center justify-between mb-6">
          <span
            className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md transition-colors"
            style={{ background: `${f.iconColor}15`, color: f.iconColor }}
          >
            {f.tag}
          </span>
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-300 group-hover:scale-110 group-hover:rotate-6 group-hover:shadow-md"
            style={{ background: f.iconBg }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke={f.iconColor}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-transform duration-300 group-hover:scale-105"
            >
              {f.iconPath}
            </svg>
          </div>
        </div>

        {/* Title */}
        <h3 className="text-ink font-bold text-[18px] tracking-tight mb-2 group-hover:text-accent transition-colors duration-200">
          {f.title}
        </h3>

        {/* Description */}
        <p className="text-muted text-[14px] leading-relaxed font-normal">
          {f.desc}
        </p>
      </div>

      {/* Bottom Micro-Metric */}
      <div className="relative z-10 mt-6 pt-4 border-t border-border/60 flex items-center justify-between text-[11px] font-medium text-muted transition-colors group-hover:border-accent/20">
        <span>{f.metricLabel}</span>
        <span className="font-bold text-ink group-hover:text-accent transition-colors">
          {f.metricValue}
        </span>
      </div>
    </div>
  );
}

const features = [
  {
    tag: "POINT OF SALE",
    title: "Fast Sales & Cart Checkout",
    desc: "Record multi-item purchases in seconds. Apply item-level discounts, handle split payments (Cash, Transfer, POS), and automatically log customer debt when payment is partial.",
    metricLabel: "Checkout speed",
    metricValue: "< 10 seconds",
    iconBg: "#fff1eb",
    iconColor: "#ff6b35",
    iconPath: (
      <>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
      </>
    ),
  },
  {
    tag: "STOCK CONTROL",
    title: "Inventory Tracking & Alerts",
    desc: "Always know your exact stock count. Set minimum threshold warnings, track restock batches and costs, and catch inventory shrinkage before it damages your business.",
    metricLabel: "Threshold alerts",
    metricValue: "Automatic",
    iconBg: "#eaf2f8",
    iconColor: "#004e89",
    iconPath: (
      <>
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
      </>
    ),
  },
  {
    tag: "CREDIT RECOVERY",
    title: "Customer Debt & Credit Ledger",
    desc: "Keep a permanent ledger of who owes you. Track installment repayments, monitor debt aging, and send polite, formatted WhatsApp reminders with one tap.",
    metricLabel: "WhatsApp reminders",
    metricValue: "1-Tap Send",
    iconBg: "#fdf0ef",
    iconColor: "#c0392b",
    iconPath: (
      <>
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
  },
  {
    tag: "CASH AUDIT",
    title: "Daily Balance & Register Close",
    desc: "Reconcile drawer cash with system expected totals at the close of trade. Instantly detect and record shortages or surpluses before locking the register for the day.",
    metricLabel: "Drawer count",
    metricValue: "Zero Missing ₦",
    iconBg: "#eafaf1",
    iconColor: "#1e8449",
    iconPath: (
      <>
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </>
    ),
  },
  {
    tag: "INSTANT INVOICING",
    title: "Thermal & WhatsApp Receipts",
    desc: "Generate professional receipts with your shop branding, customer details, and payment notes. Print directly to Bluetooth thermal printers or dispatch as clean PDFs on WhatsApp.",
    metricLabel: "Thermal formats",
    metricValue: "58mm / 80mm",
    iconBg: "#fff1eb",
    iconColor: "#ff6b35",
    iconPath: (
      <>
        <polyline points="6 9 6 2 18 2 18 9" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <rect x="6" y="14" width="12" height="8" />
      </>
    ),
  },
  {
    tag: "OFFLINE FIRST",
    title: "100% Offline SQLite Engine",
    desc: "Designed for open markets with zero signal. Every record saves locally on your phone first and automatically syncs to cloud backups the second your network reconnects.",
    metricLabel: "Internet dependency",
    metricValue: "Zero (0%)",
    iconBg: "#eafaf1",
    iconColor: "#1e8449",
    iconPath: (
      <>
        <line x1="1" y1="1" x2="23" y2="23" />
        <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
        <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
        <path d="M10.71 5.05A16 16 0 0 1 22.56 9" />
        <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
        <line x1="12" y1="20" x2="12.01" y2="20" />
      </>
    ),
  },
  {
    tag: "COST MONITORING",
    title: "Overhead Expense Logging",
    desc: "Capture every daily business overhead — shop rent, fuel & generator power, logistics, NEPA bills, and staff refreshments. Know your true take-home profit.",
    metricLabel: "Category logs",
    metricValue: "Custom Tags",
    iconBg: "#fef9f5",
    iconColor: "#b7650a",
    iconPath: (
      <>
        <rect x="2" y="4" width="20" height="16" rx="2" ry="2" />
        <line x1="12" y1="4" x2="12" y2="20" />
        <line x1="2" y1="12" x2="22" y2="12" />
      </>
    ),
  },
  {
    tag: "PROFIT INSIGHTS",
    title: "Gross Profit & Channel Analytics",
    desc: "Track your actual profit margins in real time. Compare sales across cash, transfer, and POS payments, and discover your top-performing items by revenue and margin.",
    metricLabel: "Margin tracking",
    metricValue: "Real-time",
    iconBg: "#eafaf1",
    iconColor: "#2ecc71",
    iconPath: (
      <>
        <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
        <polyline points="17 6 23 6 23 12" />
      </>
    ),
  },
  {
    tag: "ACCESS CONTROL",
    title: "Staff Roles & Permissions",
    desc: "Give your shop workers the tools they need while keeping financial secrets secure. Assign Owner, Manager, Cashier, or Auditor roles with protected cost prices.",
    metricLabel: "Team security",
    metricValue: "Role-Gated",
    iconBg: "#eaf2f8",
    iconColor: "#1a659e",
    iconPath: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </>
    ),
  },
];
