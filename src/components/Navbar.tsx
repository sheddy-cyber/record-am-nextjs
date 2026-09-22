"use client";

import { useState } from "react";
import Image from "next/image";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <nav className="w-full bg-surface border-b border-border/70 relative z-30">
      <div className="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
        {/* Brand */}
        <a
          href="#"
          className="flex items-center gap-3 group"
          onClick={(e) => {
            e.preventDefault();
            setMenuOpen(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <div className="w-10 h-10 rounded-xl bg-warm border border-[#dde8f0] flex items-center justify-center p-1.5 transition-transform duration-200 group-hover:scale-105">
            <Image src="/logo.png" alt="Record Am" width={26} height={26} className="object-contain" />
          </div>
          <span className="text-ink font-bold text-[20px] tracking-tight leading-none">Record Am</span>
        </a>

        {/* Desktop Navigation Links */}
        <div className="hidden md:flex items-center gap-10">
          <a
            href="#features"
            className="text-muted hover:text-ink text-[14px] font-medium transition-colors tracking-wide"
          >
            Features
          </a>
          <a
            href="#calculator"
            className="text-muted hover:text-ink text-[14px] font-medium transition-colors tracking-wide"
          >
            P&amp;L Estimator
          </a>
          <a
            href="#faq"
            className="text-muted hover:text-ink text-[14px] font-medium transition-colors tracking-wide"
          >
            FAQ
          </a>
        </div>

        {/* Desktop CTA */}
        <div className="hidden md:flex items-center gap-4">
          <span className="text-[11px] font-semibold text-muted tracking-wider uppercase">Android APK · Test Build</span>
          <a
            href="#download"
            className="inline-flex items-center gap-2 bg-accent hover:bg-accent-deep text-white px-5 py-2.5 rounded-xl text-[14px] font-bold transition-all shadow-[0_4px_14px_rgba(255,107,53,0.3)] hover:shadow-[0_6px_20px_rgba(255,107,53,0.4)]"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download Free
          </a>
        </div>

        {/* Mobile Hamburger (hidden on desktop screens >= 768px) */}
        <button
          className={`hamburger md:hidden ${menuOpen ? "active" : ""}`}
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle Navigation"
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>

      {/* Mobile Menu Drawer */}
      <div
        className={`md:hidden overflow-hidden transition-all duration-300 ${
          menuOpen ? "max-h-80 border-t border-border bg-white" : "max-h-0"
        }`}
      >
        <div className="px-6 py-5 flex flex-col gap-3">
          <a
            href="#features"
            onClick={() => setMenuOpen(false)}
            className="py-2 text-ink font-semibold text-[16px] border-b border-border/50"
          >
            Features
          </a>
          <a
            href="#calculator"
            onClick={() => setMenuOpen(false)}
            className="py-2 text-ink font-semibold text-[16px] border-b border-border/50"
          >
            P&amp;L Estimator
          </a>
          <a
            href="#faq"
            onClick={() => setMenuOpen(false)}
            className="py-2 text-ink font-semibold text-[16px] border-b border-border/50"
          >
            FAQ
          </a>
          <a
            href="https://github.com/sheddy-cyber/record-am/releases/download/v1.0.0/record-am.apk"
            download="record-am.apk"
            onClick={() => setMenuOpen(false)}
            className="mt-2 inline-flex items-center justify-center gap-2 bg-accent text-white px-5 py-3 rounded-xl text-[15px] font-bold shadow-[0_4px_12px_rgba(255,107,53,0.35)]"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download APK (Free)
          </a>
        </div>
      </div>
    </nav>
  );
}
