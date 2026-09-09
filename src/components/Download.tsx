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
    <section id="download" className="py-28 bg-accent text-white relative overflow-hidden">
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
              DIRECT ANDROID DOWNLOAD · FREE FOR LIFE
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
                v1.0.0 Stable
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
      </div>
    </section>
  );
}
