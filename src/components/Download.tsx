"use client";

import { useState } from "react";

export default function Download() {
  const [cardTilt, setCardTilt] = useState({ x: 0, y: 0, active: false });

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const normX = (x / rect.width - 0.5) * 2;
    const normY = (y / rect.height - 0.5) * 2;
    setCardTilt({ x: -normY * 12, y: normX * 12, active: true });
  };

  const handleCardMouseLeave = () => {
    setCardTilt({ x: 0, y: 0, active: false });
  };

  return (
    <section id="download" className="py-24 lg:py-28 bg-accent text-white relative overflow-hidden">
      {/* Subtle Background Pattern Lines for Texture */}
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
          {/* Text & Action Column */}
          <div className="max-w-xl text-center lg:text-left">
            <span className="text-white/80 text-[11px] font-black uppercase tracking-[0.25em] block mb-4">
              DIRECT ANDROID DOWNLOAD · PUBLIC PREVIEW
            </span>

            <h2 className="text-4xl sm:text-5xl lg:text-[54px] font-black text-white leading-[1.04] tracking-tight mb-6">
              Start keeping better records today.
            </h2>

            <p className="text-white/90 text-[17px] sm:text-[18px] leading-relaxed mb-8 font-normal">
              Take complete control of your sales, stock, and debtor recovery. 
              No account creation queues, no monthly subscriptions, and zero internet dependency.
            </p>

            {/* Download CTA Button with Spring Hover */}
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 mb-8">
              <a
                href="https://github.com/sheddy-cyber/record-am/releases/download/v1.0.0/record-am.apk"
                download="record-am.apk"
                className="group relative w-full sm:w-auto inline-flex items-center justify-center gap-3 bg-dark hover:bg-dark-surface text-white px-9 py-4 rounded-2xl text-[16px] font-black transition-all duration-300 shadow-[0_8px_25px_rgba(15,23,42,0.4)] hover:shadow-[0_12px_32px_rgba(15,23,42,0.6)] hover:-translate-y-1 active:translate-y-0"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-transform duration-300 group-hover:translate-y-0.5"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Download APK (Free)</span>
              </a>

              <span className="text-[12px] font-medium text-white/80 tracking-wide">
                Direct release · Instant install
              </span>
            </div>

            {/* Hardware & Version Badges */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5">
              <span className="text-[12px] font-bold text-white bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-1.5 rounded-full transition-colors cursor-default">
                ~41 MB Lean Native
              </span>
              <span className="text-[12px] font-bold text-white bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-1.5 rounded-full transition-colors cursor-default">
                Public Test Build (v1.0.0)
              </span>
              <span className="text-[12px] font-bold text-white bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-1.5 rounded-full transition-colors cursor-default">
                Android 7.0+ Nougat to 14+
              </span>
            </div>
          </div>

          {/* Showcase Visual: Authentic Merchant in Shop Recording on Device with 3D Tilt */}
          <div
            onMouseMove={handleCardMouseMove}
            onMouseLeave={handleCardMouseLeave}
            className="bg-white/10 p-2.5 sm:p-3 rounded-[32px] border border-white/25 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)] backdrop-blur-sm max-w-md w-full transition-all duration-300 cursor-pointer group select-none"
            style={{
              transform: cardTilt.active
                ? `perspective(600px) rotateX(${cardTilt.x}deg) rotateY(${cardTilt.y}deg) scale3d(1.02, 1.02, 1.02)`
                : "perspective(600px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)",
              transition: cardTilt.active ? "transform 0.08s ease-out" : "transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <div className="relative rounded-[24px] overflow-hidden aspect-[4/3] bg-dark/20">
              <img
                src="/merchant-recording.jpg"
                alt="Nigerian retail shopkeeper recording daily stock and sales on his phone"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            </div>
          </div>
        </div>

        {/* Clear, elegant callout: Public Test Purpose & Feedback */}
        <div className="mt-12 bg-dark/40 border border-white/20 rounded-2xl p-6 backdrop-blur-md flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 mt-1.5 flex-shrink-0 animate-ping"></span>
            <div>
              <p className="text-[14px] text-white font-medium leading-relaxed">
                <strong className="text-white font-bold">Public Testrun Notice:</strong> I am releasing this APK so interested users can test it out in their retail shops and share feedback. Your thoughts and suggestions will directly inform how I make the app better.
              </p>
              <p className="text-[12px] text-white/70 mt-1">
                Notice a bug, workflow friction, or have an idea? Reach out directly:
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-shrink-0 w-full sm:w-auto">
            <a
              href="https://wa.me/2349023470238?text=Hi%20Shedrach,%20I'm%20testing%20the%20Record%20Am%20APK.%20Here%27s%20my%20feedback:"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white text-[13px] font-bold shadow-sm transition-all hover:-translate-y-0.5"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>WhatsApp: 09023470238</span>
            </a>
            <a
              href="mailto:christophershedrach61@gmail.com?subject=Record%20Am%20APK%20Feedback"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-[13px] font-semibold transition-all hover:-translate-y-0.5"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span>Email Feedback</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
