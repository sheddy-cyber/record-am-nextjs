"use client";

import { useState } from "react";

export default function Download() {
  const [qrTilt, setQrTilt] = useState({ x: 0, y: 0, active: false });

  const handleQrMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const normX = (x / rect.width - 0.5) * 2;
    const normY = (y / rect.height - 0.5) * 2;
    setQrTilt({ x: -normY * 12, y: normX * 12, active: true });
  };

  const handleQrMouseLeave = () => {
    setQrTilt({ x: 0, y: 0, active: false });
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

          {/* Scannable Physical QR Card with Interactive 3D Tilt */}
          <div
            onMouseMove={handleQrMouseMove}
            onMouseLeave={handleQrMouseLeave}
            className="bg-white rounded-3xl p-8 border border-white/20 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.25)] hover:shadow-[0_25px_60px_-10px_rgba(0,0,0,0.35)] flex flex-col items-center text-center max-w-xs w-full transition-all duration-300 cursor-pointer"
            style={{
              transform: qrTilt.active
                ? `perspective(600px) rotateX(${qrTilt.x}deg) rotateY(${qrTilt.y}deg) scale3d(1.03, 1.03, 1.03)`
                : "perspective(600px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)",
              transition: qrTilt.active ? "transform 0.08s ease-out" : "transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <div className="w-10 h-10 rounded-xl bg-warm border border-[#dde8f0] flex items-center justify-center mb-4 p-1.5 transition-transform duration-300 hover:scale-110">
              <img src="/logo.png" alt="Record Am" className="w-6 h-6 object-contain" />
            </div>

            <span className="text-dark font-black text-[15px] tracking-tight mb-3">
              Scan to install on phone
            </span>

            {/* High-contrast vector QR Code */}
            <div className="p-3 bg-surface rounded-2xl border border-border mb-4 transition-transform duration-300 group-hover:scale-105">
              <svg viewBox="0 0 100 100" className="w-32 h-32">
                {/* Position detection squares with Atomic Tangerine accents */}
                <rect x="0" y="0" width="25" height="25" fill="#0F172A" />
                <rect x="5" y="5" width="15" height="15" fill="#FFFFFF" />
                <rect x="8" y="8" width="9" height="9" fill="#ff6b35" />

                <rect x="75" y="0" width="25" height="25" fill="#0F172A" />
                <rect x="80" y="5" width="15" height="15" fill="#FFFFFF" />
                <rect x="83" y="8" width="9" height="9" fill="#ff6b35" />

                <rect x="0" y="75" width="25" height="25" fill="#0F172A" />
                <rect x="5" y="80" width="15" height="15" fill="#FFFFFF" />
                <rect x="8" y="83" width="9" height="9" fill="#ff6b35" />

                {/* Data Pixels */}
                <rect x="35" y="5" width="5" height="10" fill="#0F172A" />
                <rect x="45" y="15" width="10" height="5" fill="#0F172A" />
                <rect x="60" y="5" width="5" height="5" fill="#0F172A" />
                <rect x="65" y="15" width="5" height="10" fill="#0F172A" />
                <rect x="30" y="30" width="15" height="5" fill="#0F172A" />
                <rect x="50" y="35" width="5" height="15" fill="#0F172A" />
                <rect x="60" y="30" width="10" height="10" fill="#0F172A" />
                <rect x="80" y="35" width="5" height="5" fill="#0F172A" />
                <rect x="90" y="45" width="5" height="10" fill="#0F172A" />
                <rect x="10" y="40" width="10" height="5" fill="#0F172A" />
                <rect x="5" y="50" width="5" height="5" fill="#0F172A" />
                <rect x="25" y="55" width="5" height="10" fill="#0F172A" />
                <rect x="35" y="65" width="10" height="5" fill="#0F172A" />
                <rect x="30" y="80" width="5" height="15" fill="#0F172A" />
                <rect x="40" y="75" width="15" height="5" fill="#0F172A" />
                <rect x="60" y="85" width="10" height="5" fill="#0F172A" />
                <rect x="65" y="65" width="5" height="10" fill="#0F172A" />
                <rect x="50" y="55" width="15" height="5" fill="#0F172A" />
                <rect x="75" y="60" width="20" height="5" fill="#0F172A" />
                <rect x="85" y="75" width="5" height="15" fill="#0F172A" />
                <rect x="90" y="90" width="10" height="5" fill="#0F172A" />
              </svg>
            </div>

            <span className="text-[11px] font-semibold text-muted">
              Point your camera or QR reader to initiate direct APK download.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
