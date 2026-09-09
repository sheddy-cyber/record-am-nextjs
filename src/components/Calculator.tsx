"use client";

import { useState, useEffect, useRef } from "react";

function useAnimatedNumber(target: number, duration = 300) {
  const [current, setCurrent] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const start = currentRef.current;
    const diff = target - start;
    if (diff === 0) return;

    const startTime = performance.now();
    let frameId: number;

    function step(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Fast cubic ease-out for responsive fluid counter
      const ease = 1 - Math.pow(1 - progress, 3);
      const val = Math.round(start + diff * ease);
      currentRef.current = val;
      setCurrent(val);

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      }
    }

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [target, duration]);

  return current;
}

export default function Calculator() {
  const [dailySales, setDailySales] = useState(85000);
  const [leakagePct, setLeakagePct] = useState(8);
  const [userInteracted, setUserInteracted] = useState(false);
  const idleTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Self-animation that works reliably on both desktop and mobile
  useEffect(() => {
    if (userInteracted) return;

    let step = 0;
    const salesPts = [65000, 110000, 160000, 220000, 125000, 85000];
    const leakPts = [6, 9, 12, 15, 10, 8];

    const interval = setInterval(() => {
      step = (step + 1) % salesPts.length;
      setDailySales(salesPts[step]);
      setLeakagePct(leakPts[step]);
    }, 3200);

    return () => clearInterval(interval);
  }, [userInteracted]);

  const handleUserChange = () => {
    setUserInteracted(true);
    // After 12 seconds of idle inactivity, resume subtle demonstration
    if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current);
    idleTimeoutRef.current = setTimeout(() => {
      setUserInteracted(false);
    }, 12000);
  };

  const rawAnnualTurnover = dailySales * 300; // 300 active trading days
  const rawProjectedLoss = rawAnnualTurnover * (leakagePct / 100);
  const rawRecoverableProfit = Math.round(rawProjectedLoss * 0.85);

  // Smooth interpolated numbers (shorter duration for instant mobile touch feedback)
  const animatedSales = useAnimatedNumber(dailySales, 180);
  const animatedTurnover = useAnimatedNumber(rawAnnualTurnover, 220);
  const animatedLoss = useAnimatedNumber(rawProjectedLoss, 220);
  const animatedRecoverable = useAnimatedNumber(rawRecoverableProfit, 220);

  return (
    <section id="calculator" className="py-28 bg-surface-dim/40 border-b border-border">
      <div className="max-w-6xl mx-auto px-6">
        {/* Header */}
        <div className="max-w-2xl mb-14">
          <span className="text-accent text-[11px] font-black uppercase tracking-[0.2em] block mb-3">
            P&amp;L LEAKAGE ESTIMATOR
          </span>
          <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-black text-ink leading-[1.08] tracking-tight mb-4">
            How much money is slipping through your counter?
          </h2>
          <p className="text-muted text-[16px] leading-relaxed font-normal">
            Paper books, forgotten credit logs, and untracked shop expenses silently drain retail capital.
            Adjust the trade sliders to project what sharp recording recovers for your shop.
          </p>
        </div>

        {/* The Trade Ledger Card */}
        <div className="bg-card border border-border rounded-3xl p-8 lg:p-12 shadow-[0_15px_40px_-15px_rgba(0,78,137,0.08)]">
          {/* Sliders Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 pb-12 border-b border-border">
            {/* Slider 1: Daily Revenue */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-ink text-[15px] font-bold tracking-tight">
                  Average Daily Sales Volume
                </span>
                <span className="text-accent text-[20px] font-black tracking-tight font-mono">
                  ₦{animatedSales.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={10000}
                max={500000}
                step={5000}
                value={dailySales}
                onInput={(e) => {
                  handleUserChange();
                  setDailySales(Number(e.currentTarget.value));
                }}
                onChange={(e) => {
                  handleUserChange();
                  setDailySales(Number(e.target.value));
                }}
                className="my-3 w-full cursor-pointer"
                style={{ touchAction: "pan-y" }}
              />
              <div className="flex justify-between text-[11px] font-bold text-muted uppercase tracking-wider">
                <span>₦10,000 / day</span>
                <span>₦500,000 / day</span>
              </div>
            </div>

            {/* Slider 2: Estimated Leakage Rate */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-ink text-[15px] font-bold tracking-tight">
                  Unrecorded Credit &amp; Shrinkage Rate
                </span>
                <span className="text-accent text-[20px] font-black tracking-tight font-mono">
                  {leakagePct}%
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={20}
                step={1}
                value={leakagePct}
                onInput={(e) => {
                  handleUserChange();
                  setLeakagePct(Number(e.currentTarget.value));
                }}
                onChange={(e) => {
                  handleUserChange();
                  setLeakagePct(Number(e.target.value));
                }}
                className="my-3 w-full cursor-pointer"
                style={{ touchAction: "pan-y" }}
              />
              <div className="flex justify-between text-[11px] font-bold text-muted uppercase tracking-wider">
                <span>2% (Tight audit)</span>
                <span>20% (Heavy book leakage)</span>
              </div>
            </div>
          </div>

          {/* Audit Results Bar (Completely flat and grounded - no move up / shadow animation) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-10">
            {/* Box 1 */}
            <div className="bg-surface rounded-2xl p-6 border border-border">
              <span className="text-muted text-[11px] font-black uppercase tracking-wider block mb-1">
                PROJECTED ANNUAL TURNOVER
              </span>
              <span className="text-[30px] font-black text-ink block tracking-tight font-mono">
                ₦{animatedTurnover.toLocaleString()}
              </span>
              <span className="text-[12px] text-muted mt-2 block font-normal">
                Estimated over 300 trading days
              </span>
            </div>

            {/* Box 2 */}
            <div className="bg-surface rounded-2xl p-6 border border-red-100">
              <span className="text-red-500 text-[11px] font-black uppercase tracking-wider block mb-1">
                ESTIMATED ANNUAL CAPITAL LOSS
              </span>
              <span className="text-[30px] font-black text-[#c0392b] block tracking-tight font-mono">
                -₦{animatedLoss.toLocaleString()}
              </span>
              <span className="text-[12px] text-muted mt-2 block font-normal">
                Lost to untracked debt, shrinkage &amp; errors
              </span>
            </div>

            {/* Box 3 */}
            <div className="bg-warm/40 rounded-2xl p-6 border border-accent/20">
              <span className="text-accent-deep text-[11px] font-black uppercase tracking-wider block mb-1">
                RECOVERABLE WITH RECORD AM
              </span>
              <span className="text-[30px] font-black text-accent-deep block tracking-tight font-mono">
                +₦{animatedRecoverable.toLocaleString()}
              </span>
              <span className="text-[12px] text-ink font-semibold mt-2 block">
                Recovered through 1-tap WhatsApp debt logs
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
