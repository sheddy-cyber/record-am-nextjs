"use client";

import Link from "next/link";
import { useState } from "react";
import BrandMark from "@/components/ra/BrandMark";
import Icon from "@/components/ra/Icon";

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#web-app", label: "Web app" },
  { href: "#faq", label: "FAQ" },
];

export default function LandingNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 bg-ra-paper/85 backdrop-blur-md border-b border-ra-line">
      <div className="mx-auto w-full max-w-[1160px] px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <a href="#" className="flex items-center gap-2.5" onClick={() => setOpen(false)}>
          <BrandMark size={32} />
          <span className="text-[17px] font-semibold tracking-[-0.3px]">Record Am</span>
        </a>
        <nav aria-label="Main" className="hidden md:flex items-center gap-8 text-[14.5px] font-medium text-ra-graphite">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="hover:text-ra-ink transition-colors">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="hidden md:flex items-center gap-2">
          <Link href="/login" className="h-10 px-4 inline-flex items-center rounded-[12px] text-[14.5px] font-semibold hover:bg-ra-wash">
            Sign in
          </Link>
          <a href="#request-access" className="h-10 px-4 inline-flex items-center rounded-[12px] bg-ra-ink text-ra-on-ink text-[14.5px] font-semibold hover:opacity-90">
            Request access
          </a>
        </div>
        <button
          type="button"
          className="md:hidden w-10 h-10 -mr-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash"
          aria-expanded={open}
          aria-controls="landing-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? (
            <Icon name="x" size={22} />
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M4.5 8h15M4.5 16h15" />
            </svg>
          )}
        </button>
      </div>
      {open && (
        <div id="landing-menu" className="md:hidden border-t border-ra-line bg-ra-paper px-5 pb-5">
          <nav aria-label="Main" className="flex flex-col py-2">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="py-3 text-[16.5px] font-medium border-b border-ra-line-soft">
                {l.label}
              </a>
            ))}
            <Link href="/login" className="py-3 text-[16.5px] font-medium">
              Sign in to the web app
            </Link>
          </nav>
          <a
            href="#request-access"
            onClick={() => setOpen(false)}
            className="mt-2 h-[52px] w-full inline-flex items-center justify-center rounded-2xl bg-ra-ink text-ra-on-ink text-[16px] font-semibold"
          >
            Request access
          </a>
        </div>
      )}
    </header>
  );
}
