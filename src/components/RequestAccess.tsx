"use client";

import { useState } from "react";
import { emailRequestUrl, whatsappRequestUrl, WHATSAPP_DISPLAY } from "@/config/contact";
import RequestForm from "./RequestForm";

export default function RequestAccess() {
  const [cardTilt, setCardTilt] = useState({ x: 0, y: 0, active: false });

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const normY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setCardTilt({ x: -normY * 12, y: normX * 12, active: true });
  };

  return (
    <section id="request-access" className="py-24 lg:py-28 bg-accent text-white relative overflow-hidden scroll-mt-4">
      <div className="absolute inset-0 opacity-10 pointer-events-none">
        <svg width="100%" height="100%">
          <defs>
            <pattern id="gridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#fff" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#gridPattern)" />
        </svg>
      </div>

      <div className="max-w-6xl mx-auto px-6 relative z-10">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-12 lg:gap-16">
          <div className="max-w-xl text-center lg:text-left">
            <span className="text-white/80 text-[11px] font-black uppercase tracking-[0.25em] block mb-4">
              INVITE-ONLY · REQUEST ACCESS
            </span>

            <h2 className="text-4xl sm:text-5xl lg:text-[54px] font-black text-white leading-[1.04] tracking-tight mb-6">
              Start keeping better records today.
            </h2>

            <p className="text-white/90 text-[17px] sm:text-[18px] leading-relaxed mb-8 font-normal">
              Record Am is being tested with a small group of shops. Tell me your name, your business and what
              you want to use it for, and I&apos;ll get back to you personally with the Android app or access to the
              web app.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 mb-6">
              <a
                href={whatsappRequestUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-3 bg-[#25D366] hover:bg-[#20ba59] text-white px-7 py-4 rounded-2xl text-[16px] font-black transition-all duration-300 shadow-[0_8px_25px_rgba(15,23,42,0.3)] hover:-translate-y-1 active:translate-y-0"
              >
                <WhatsAppIcon />
                <span>Request on WhatsApp</span>
              </a>
              <a
                href={emailRequestUrl()}
                className="inline-flex items-center justify-center gap-3 bg-dark hover:bg-dark-surface text-white px-7 py-4 rounded-2xl text-[16px] font-black transition-all duration-300 shadow-[0_8px_25px_rgba(15,23,42,0.4)] hover:-translate-y-1 active:translate-y-0"
              >
                <MailIcon />
                <span>Request by email</span>
              </a>
            </div>

            <p className="text-[13px] text-white/80">
              WhatsApp: {WHATSAPP_DISPLAY} · Or fill in the short form below.
            </p>
          </div>

          <div
            onMouseMove={handleCardMouseMove}
            onMouseLeave={() => setCardTilt({ x: 0, y: 0, active: false })}
            className="bg-white/10 p-2.5 sm:p-3 rounded-[32px] border border-white/25 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)] backdrop-blur-sm max-w-md w-full transition-all duration-300 group select-none"
            style={{
              transform: cardTilt.active
                ? `perspective(600px) rotateX(${cardTilt.x}deg) rotateY(${cardTilt.y}deg) scale3d(1.02, 1.02, 1.02)`
                : "perspective(600px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)",
              transition: cardTilt.active ? "transform 0.08s ease-out" : "transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <div className="relative rounded-[24px] overflow-hidden aspect-[4/3] bg-dark/20">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/merchant-recording.jpg"
                alt="Nigerian retail shopkeeper recording daily stock and sales on his phone"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            </div>
          </div>
        </div>

        <div className="mt-14">
          <RequestForm />
        </div>
      </div>
    </section>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.43-9.43a9.37 9.37 0 0 1 9.42 9.44c0 5.2-4.23 9.42-9.44 9.42zm8.02-17.45A11.27 11.27 0 0 0 12.05.72C5.8.72.72 5.8.72 12.05c0 2 .52 3.94 1.51 5.66L.63 23.5l5.92-1.55a11.3 11.3 0 0 0 5.5 1.4h.01c6.25 0 11.33-5.08 11.33-11.33 0-3.03-1.18-5.87-3.32-8.01z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}
