"use client";

import { useState } from "react";

const faqs = [
  {
    num: "01",
    q: "Does it work without internet?",
    a: "Yes — 100% offline. Every sale, inventory change, expense, and debtor log is stored locally on your device using SQLite. When your phone reconnects to mobile data or Wi-Fi, changes sync automatically to secure cloud storage in the background.",
  },
  {
    num: "02",
    q: "Is my business data private and secure?",
    a: "Your records belong strictly to you. Offline data is protected inside your phone's encrypted sandboxed storage, and cloud backups are guarded by Supabase Row-Level Security (RLS). Nobody else — including staff without permissions — can view your trade secrets or margins.",
  },
  {
    num: "03",
    q: "How do I install the APK on Android?",
    a: "Download the APK file directly from this page. On your Android phone, tap the downloaded file to install. If prompted, toggle 'Allow from this source' in your Android security settings. The app installs in seconds with zero bloat.",
  },
  {
    num: "04",
    q: "What Android version do I need?",
    a: "Record Am runs smoothly on Android 7.0 (Nougat) all the way through modern Android 14+. The APK is compiled specifically for your device architecture (under 45 MB) to ensure fast installation on both budget and flagship phones.",
  },
  {
    num: "05",
    q: "Can I manage multiple shops or branches?",
    a: "Yes. Each branch or shop can be managed with dedicated login profiles, allowing store owners to keep distinct inventory catalogs, daily cash drawers, and sales records per location without mixing accounts.",
  },
  {
    num: "06",
    q: "Is this a test build, and how can I share feedback?",
    a: "Yes, I am currently test-running Record Am and releasing this APK so interested users can test it out in their stores. Your feedback will directly inform upcoming improvements and features. You can send thoughts, bug reports, or suggestions directly on WhatsApp (09023470238) or email christophershedrach61@gmail.com.",
  },
  {
    num: "07",
    q: "Is it really 100% free with no hidden charges?",
    a: "Yes. Record Am is completely free. There are no monthly subscription fees, no locked premium paywalls, and no ads interrupting your counter checkout. It is built as a robust, practical retail utility for everyday trade.",
  },
];

export default function FAQ() {
  const [active, setActive] = useState<number | null>(null);

  return (
    <section id="faq" className="py-28 bg-card border-b border-border">
      <div className="max-w-4xl mx-auto px-6">
        {/* Header */}
        <div className="mb-14">
          <span className="text-accent text-[11px] font-black uppercase tracking-[0.2em] block mb-3">
            CLEAR ANSWERS
          </span>
          <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-black text-ink leading-[1.08] tracking-tight mb-4">
            Frequently asked questions
          </h2>
          <p className="text-muted text-[16px] leading-relaxed font-normal">
            Everything you need to know about offline storage, device compatibility, data safety, and testing.
          </p>
        </div>

        {/* Accordion List */}
        <div className="border-t border-border">
          {faqs.map((faq, i) => {
            const isOpen = active === i;
            return (
              <div key={i} className="border-b border-border transition-colors">
                <button
                  type="button"
                  onClick={() => setActive(isOpen ? null : i)}
                  className="w-full flex items-center justify-between py-6 text-left group cursor-pointer select-none"
                  aria-expanded={isOpen}
                >
                  <div className="flex items-center gap-4 pr-4">
                    <span className="text-[12px] font-mono font-bold text-muted/60 group-hover:text-accent transition-colors">
                      {faq.num}
                    </span>
                    <span className="text-ink font-bold text-[17px] group-hover:text-accent transition-colors tracking-tight">
                      {faq.q}
                    </span>
                  </div>

                  <div
                    className={`w-8 h-8 rounded-full border border-border flex items-center justify-center flex-shrink-0 transition-all duration-300 group-hover:border-accent ${
                      isOpen ? "rotate-180 bg-accent text-white border-accent" : "text-muted"
                    }`}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </div>
                </button>

                {/* Collapsible Container: Guaranteed completely hidden when collapsed */}
                <div className={`faq-body ${isOpen ? "open" : ""}`}>
                  <div className="min-h-0 overflow-hidden">
                    <div className="pl-9 pr-6 pb-6 pt-1">
                      <p className="text-muted text-[15px] leading-relaxed font-normal">
                        {faq.a}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
