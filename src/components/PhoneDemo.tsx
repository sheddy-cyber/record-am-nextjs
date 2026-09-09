"use client";

import { useState, useRef, useEffect } from "react";

export default function PhoneDemo() {
  const [revenueHidden, setRevenueHidden] = useState(false);
  const [activeTab, setActiveTab] = useState<"hub" | "inventory" | "sales" | "debts" | "more">("hub");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [displayedRevenue, setDisplayedRevenue] = useState(0);
  const [isBellRinging, setIsBellRinging] = useState(false);

  // 3D Parallax Tilt State
  const phoneRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0, glareX: 50, glareY: 0, active: false });

  // Initial Count-Up Animation
  useEffect(() => {
    const target = 148500;
    const duration = 1400; // ms
    const startTime = performance.now();

    function step(currentTime: number) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out expo curve
      const easeProgress = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setDisplayedRevenue(Math.round(easeProgress * target));

      if (progress < 1) {
        requestAnimationFrame(step);
      }
    }

    const frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, []);

  // Toast Auto-Dismiss
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 2400);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // Handle Mouse Move for 3D Tilt
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!phoneRef.current) return;
    const rect = phoneRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    // Normalized [-1, 1]
    const normX = (x / rect.width - 0.5) * 2;
    const normY = (y / rect.height - 0.5) * 2;

    const maxTilt = 12; // degrees
    setTilt({
      x: -normY * maxTilt,
      y: normX * maxTilt,
      glareX: 30 + normX * 40,
      glareY: 30 + normY * 30,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ x: 0, y: 0, glareX: 50, glareY: 0, active: false });
  };

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
  };

  const triggerBell = () => {
    setIsBellRinging(true);
    triggerToast("🔔 2 unread low-stock notifications");
    setTimeout(() => setIsBellRinging(false), 1200);
  };

  return (
    <div
      ref={phoneRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`flagship-phone select-none cursor-pointer transition-transform duration-300 ${
        !tilt.active ? "animate-float" : ""
      }`}
      style={{
        transform: tilt.active
          ? `perspective(1000px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg) scale3d(1.02, 1.02, 1.02)`
          : "perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)",
        transition: tilt.active ? "transform 0.08s ease-out" : "transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      {/* Dynamic Island / Hardware cutout */}
      <div className="flagship-island">
        <div className="flagship-camera"></div>
      </div>

      {/* Screen Glare Highlight with Dynamic Light Following */}
      <div
        className="flagship-glare transition-opacity duration-300"
        style={{
          background: `linear-gradient(${115 + tilt.y * 2}deg, rgba(255, 255, 255, ${
            tilt.active ? 0.14 : 0.08
          }) 0%, rgba(255, 255, 255, 0) 65%)`,
        }}
      ></div>

      {/* Phone Screen: Exact Steel Azure (#004e89) Dashboard from User's App */}
      <div className="flagship-screen">
        {/* Status Bar */}
        <div className="pt-4 px-6 flex items-center justify-between text-white/80 text-[11px] font-medium z-10">
          <span>10:09</span>
          <div className="flex items-center gap-1.5 text-[10px]">
            <span>5G</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 3c-4.97 0-9 4.03-9 9 0 2.12.74 4.07 1.97 5.61L12 22l7.03-4.39C20.26 16.07 21 14.12 21 12c0-4.97-4.03-9-9-9z" />
            </svg>
            <span>94%</span>
          </div>
        </div>

        {/* Floating Mini Interactive Toast */}
        {toastMessage && (
          <div className="absolute top-12 left-4 right-4 z-30 animate-toast">
            <div className="bg-dark/95 backdrop-blur-md text-white text-[11px] font-bold py-2 px-3 rounded-xl border border-white/20 shadow-xl flex items-center justify-between">
              <span>{toastMessage}</span>
              <span className="text-[9px] text-accent font-black uppercase">LIVE</span>
            </div>
          </div>
        )}

        {/* Dashboard Content Container */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-3 pb-2 flex flex-col justify-between">
          <div>
            {/* App Header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                {/* Profile Circle Avatar with Initials */}
                <div className="w-10 h-10 rounded-full bg-[#003b68] border border-[#efefd0]/40 flex items-center justify-center text-[#efefd0] font-bold text-[14px] shadow-sm">
                  MC
                </div>
                <div>
                  <h3 className="text-[#efefd0] font-bold text-[18px] leading-tight tracking-tight">
                    Good morning
                  </h3>
                  <p className="text-[#efefd0]/75 text-[11px] font-medium tracking-wide">
                    Shedrach · Wed, 9 Sep
                  </p>
                </div>
              </div>

              {/* Notification Bell with Ringing Animation & Unread Badge */}
              <div className="relative">
                <button
                  onClick={triggerBell}
                  className={`w-10 h-10 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center text-white transition-colors hover:bg-white/15 cursor-pointer ${
                    isBellRinging ? "animate-bell" : "animate-bell"
                  }`}
                  aria-label="2 Unread Notifications"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </button>
                {/* 2 Unread Notification Badge */}
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-accent text-white text-[10px] font-black flex items-center justify-center border-2 border-[#004e89] shadow-md animate-pulse pointer-events-none">
                  2
                </span>
              </div>
            </div>

            {/* Aura Circle with Revenue Amount */}
            <div className="my-1 py-3 flex flex-col items-center justify-center relative">
              {/* Radial Aura Glow with Gentle Ambient Pulse */}
              <div className="w-48 h-48 rounded-full bg-white/[0.06] absolute -z-0 blur-[1px] animate-aura"></div>

              {/* Overline with Privacy Toggle */}
              <div
                className="flex items-center gap-1.5 cursor-pointer text-white/60 hover:text-white/90 transition-colors z-10 mb-1 active:scale-95"
                onClick={() => setRevenueHidden(!revenueHidden)}
              >
                <span className="text-[10px] font-bold uppercase tracking-[0.16em]">
                  TODAY&apos;S REVENUE
                </span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {revenueHidden ? (
                    <>
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </>
                  ) : (
                    <>
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </>
                  )}
                </svg>
              </div>

              {/* Animated Atomic Tangerine Revenue Figure */}
              <div className="z-10 text-accent font-black tracking-tight text-center">
                {revenueHidden ? (
                  <span className="text-[34px] leading-none tracking-widest text-accent">₦••••••</span>
                ) : (
                  <div className="flex items-baseline justify-center">
                    <span className="text-[35px] font-black leading-none text-accent">
                      ₦{displayedRevenue.toLocaleString()}
                    </span>
                    <span className="text-[21px] font-bold text-accent/90">.00</span>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Action Pill Buttons with Interactive Toast Feedback */}
            <div
              className="flex items-center justify-between gap-1.5 my-2.5 py-0.5 overflow-hidden no-scrollbar"
              style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
            >
              <button
                onClick={() => triggerToast("🛒 New POS sale checkout opened")}
                className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 text-white text-[10px] font-bold shadow-sm whitespace-nowrap transition-all cursor-pointer"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <circle cx="9" cy="21" r="1" />
                  <circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                </svg>
                <span>Record Sale</span>
              </button>

              <button
                onClick={() => triggerToast("📦 Restock batch catalog opened")}
                className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 text-white text-[10px] font-bold shadow-sm whitespace-nowrap transition-all cursor-pointer"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Add Stock</span>
              </button>

              <button
                onClick={() => triggerToast("₦ Overhead shop expense logged")}
                className="flex-1 flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 text-white text-[10px] font-bold shadow-sm whitespace-nowrap transition-all cursor-pointer"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Expense</span>
              </button>
            </div>

            {/* Inventory Alert Banner Card */}
            <div
              onClick={() => triggerToast("⚠️ 1 product low: Rice 50kg (3 bags left)")}
              className="mt-2.5 p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/10 border border-white/10 flex items-center justify-between shadow-sm cursor-pointer transition-colors active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center text-red-300 font-bold text-[12px]">
                  !
                </div>
                <div>
                  <span className="block text-[9px] font-bold text-accent uppercase tracking-wider leading-tight">
                    INVENTORY ALERT
                  </span>
                  <span className="block text-white font-semibold text-[11px] leading-tight">
                    1 product is running low
                  </span>
                </div>
              </div>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </div>

            {/* Changed & Active Recent Transactions */}
            <div className="mt-3.5">
              <div className="flex items-center justify-between mb-2">
                <span className="block text-[10px] font-bold text-white/50 uppercase tracking-[0.14em]">
                  RECENT ACTIVITY
                </span>
                <span className="text-[9px] font-semibold text-[#2ecc71] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2ecc71] animate-ping"></span>
                  Live
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {/* Item 1: Debt Repayment */}
                <div
                  onClick={() => triggerToast("🧾 Receipt: Chidera Okon paid ₦45,000 via Transfer")}
                  className="flex items-center justify-between py-1.5 px-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-blue-400/20 text-blue-300 flex items-center justify-center">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <polyline points="23 4 23 10 17 10" />
                        <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-white font-semibold text-[12px] leading-tight">Chidera Okon</span>
                      <span className="block text-white/50 text-[9px]">Debt settlement · 10:48 AM</span>
                    </div>
                  </div>
                  <span className="text-[#2ecc71] font-bold text-[12px]">+₦45,000</span>
                </div>

                {/* Item 2: Major Sale */}
                <div
                  onClick={() => triggerToast("🧾 Receipt: Mama Blessing bought 2x Rice, 1x Oil")}
                  className="flex items-center justify-between py-1.5 px-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-emerald-400/20 text-emerald-300 flex items-center justify-center">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-white font-semibold text-[12px] leading-tight">Mama Blessing</span>
                      <span className="block text-white/50 text-[9px]">2x Rice 50kg, 1x Oil · 10:32 AM</span>
                    </div>
                  </div>
                  <span className="text-[#2ecc71] font-bold text-[12px]">+₦98,000</span>
                </div>

                {/* Item 3: Quick POS Walk-in */}
                <div
                  onClick={() => triggerToast("🧾 Receipt: Walk-in POS print purchase")}
                  className="flex items-center justify-between py-1.5 px-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-emerald-400/20 text-emerald-300 flex items-center justify-center">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-white font-semibold text-[12px] leading-tight">Walk-in Customer</span>
                      <span className="block text-white/50 text-[9px]">5x Notebooks, 1x Math Set · 10:14 AM</span>
                    </div>
                  </div>
                  <span className="text-[#2ecc71] font-bold text-[12px]">+₦5,500</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Native Tab Bar: Deep Slate (#0F172A) */}
          <div className="mt-3 -mx-4 -mb-2 bg-[#0F172A] border-t border-white/10 px-2 pt-2 pb-2.5 flex items-center justify-around">
            {/* Hub (Selected) */}
            <button
              onClick={() => setActiveTab("hub")}
              className="flex flex-col items-center gap-1 text-accent transition-transform active:scale-95"
            >
              <div className="px-3 py-1 rounded-xl bg-accent/15 border border-accent/40">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
              </div>
              <span className="text-[9px] font-bold tracking-tight">Hub</span>
            </button>

            {/* Inventory */}
            <button
              onClick={() => {
                setActiveTab("inventory");
                triggerToast("📦 248 products in stock");
              }}
              className={`flex flex-col items-center gap-1 transition-all active:scale-95 ${
                activeTab === "inventory" ? "text-accent" : "text-white/45 hover:text-white/80"
              }`}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
              <span className="text-[9px] font-medium">Inventory</span>
            </button>

            {/* Sales */}
            <button
              onClick={() => {
                setActiveTab("sales");
                triggerToast("🛒 14 sales completed today");
              }}
              className={`flex flex-col items-center gap-1 transition-all active:scale-95 ${
                activeTab === "sales" ? "text-accent" : "text-white/45 hover:text-white/80"
              }`}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              <span className="text-[9px] font-medium">Sales</span>
            </button>

            {/* Debts */}
            <button
              onClick={() => {
                setActiveTab("debts");
                triggerToast("👥 3 active customer debts");
              }}
              className={`flex flex-col items-center gap-1 transition-all active:scale-95 ${
                activeTab === "debts" ? "text-accent" : "text-white/45 hover:text-white/80"
              }`}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <span className="text-[9px] font-medium">Debts</span>
            </button>

            {/* More */}
            <button
              onClick={() => {
                setActiveTab("more");
                triggerToast("⚙️ Settings, staff roles & Bluetooth print");
              }}
              className={`flex flex-col items-center gap-1 transition-all active:scale-95 ${
                activeTab === "more" ? "text-accent" : "text-white/45 hover:text-white/80"
              }`}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
              <span className="text-[9px] font-medium">More</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
