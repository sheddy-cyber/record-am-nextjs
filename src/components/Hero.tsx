import PhoneDemo from "./PhoneDemo";

export default function Hero() {
  return (
    <section className="pt-12 sm:pt-16 pb-16 lg:pt-16 lg:pb-24 border-b border-border bg-gradient-to-b from-surface via-surface to-surface-dim/40">
      <div className="max-w-6xl mx-auto px-6">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-12 lg:gap-16">
          {/* Editorial Content Column */}
          <div className="flex-1 max-w-2xl">
            {/* Tagline / Market Badge */}
            <div className="inline-flex items-center gap-2.5 bg-warm border border-[#dde8f0] px-4 py-2 rounded-full mb-8 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-accent animate-ping"></span>
              <span className="text-[12px] font-bold text-ink uppercase tracking-wider">
                V1.0.0 RELEASE · ANDROID NATIVE
              </span>
            </div>

            {/* Main Headline: Exactly user requested */}
            <h1 className="text-[44px] sm:text-[56px] lg:text-[68px] font-black text-ink leading-[1.02] tracking-tight mb-6">
              Sales, stock, expenses? <br />
              <span className="text-accent underline decoration-[#ff6b35]/30 underline-offset-8">
                Record am!
              </span>
            </h1>

            {/* Unconventional, grounded copy */}
            <p className="text-muted text-[17px] sm:text-[19px] leading-relaxed mb-8 max-w-xl font-normal">
              Built for Nigerian retail shops that run at high speed. 
              Manage inventory, record multi-item sales, track customer debt on WhatsApp, and balance daily cash — without needing the internet.
            </p>

            {/* Replaced checkmarks with bespoke vector SVG icons */}
            <div className="flex flex-wrap gap-2.5 mb-10 text-[12px] font-semibold text-ink">
              {/* Icon 1: Offline SQLite Database */}
              <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-sm flex items-center gap-2.5">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-accent"
                >
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                </svg>
                <span>100% Offline SQLite</span>
              </div>

              {/* Icon 2: Zero Monthly Fees / Price Tag */}
              <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-sm flex items-center gap-2.5">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-accent"
                >
                  <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                  <line x1="7" y1="7" x2="7.01" y2="7" />
                </svg>
                <span>Zero Monthly Fees</span>
              </div>

              {/* Icon 3: WhatsApp Receipt Message */}
              <div className="px-3.5 py-2 rounded-xl bg-card border border-border shadow-sm flex items-center gap-2.5">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-accent"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  <line x1="8" y1="9" x2="16" y2="9" />
                  <line x1="8" y1="13" x2="13" y2="13" />
                </svg>
                <span>WhatsApp Receipts</span>
              </div>
            </div>

            {/* CTAs */}
            <div className="flex flex-wrap items-center gap-4">
              <a
                href="#download"
                className="inline-flex items-center gap-3 bg-accent hover:bg-accent-deep text-white px-8 py-4 rounded-2xl text-[16px] font-bold transition-all shadow-[0_6px_20px_rgba(255,107,53,0.35)] hover:shadow-[0_8px_25px_rgba(255,107,53,0.45)] hover:-translate-y-0.5"
              >
                <svg
                  width="19"
                  height="19"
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
                <span>Download Signed APK</span>
              </a>

              {/* Updated messaging: Explore Key Features instead of 9 Modules */}
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-7 py-4 rounded-2xl text-[15px] font-bold text-ink bg-card border border-border hover:border-border-dark transition-all hover:bg-surface"
              >
                <span>Explore Key Features</span>
                <span className="text-muted">↓</span>
              </a>
            </div>
          </div>

          {/* Phone Hardware Chassis Column */}
          <div className="flex-shrink-0 relative py-4 lg:py-0">
            <PhoneDemo />
          </div>
        </div>
      </div>

      {/* Dual Trade Ledger Ticker Tapes: Opposite Scrolling Directions with Smooth Edge Fade Mask */}
      <div className="mt-16 border-t border-border bg-card overflow-hidden shadow-inner flex flex-col ticker-mask">
        {/* Track 1: Moving Left */}
        <div className="py-3 border-b border-border/50">
          <div className="ticker-track-left flex items-center gap-10 text-[11px] font-black tracking-widest uppercase text-muted/75">
            <span>ONITSHA MAIN MARKET</span>
            <span className="text-accent">★</span>
            <span>ALABA INTERNATIONAL</span>
            <span className="text-accent">★</span>
            <span>BALOGUN LAGOS</span>
            <span className="text-accent">★</span>
            <span>KURMI MARKET KANO</span>
            <span className="text-accent">★</span>
            <span>BODIJA IBADAN</span>
            <span className="text-accent">★</span>
            <span>ARIARIA ABA</span>
            <span className="text-accent">★</span>
            <span>WUSE MARKET ABUJA</span>
            <span className="text-accent">★</span>
            <span>OIL MILL PORT HARCOURT</span>
            <span className="text-accent">★</span>
            <span>100% OFFLINE RESILIENCE</span>
            <span className="text-accent">★</span>
            <span>END-OF-DAY CASH RECONCILIATION</span>
            <span className="text-accent">★</span>
            {/* Repeated for seamless loop */}
            <span>ONITSHA MAIN MARKET</span>
            <span className="text-accent">★</span>
            <span>ALABA INTERNATIONAL</span>
            <span className="text-accent">★</span>
            <span>BALOGUN LAGOS</span>
            <span className="text-accent">★</span>
            <span>KURMI MARKET KANO</span>
            <span className="text-accent">★</span>
            <span>BODIJA IBADAN</span>
            <span className="text-accent">★</span>
            <span>ARIARIA ABA</span>
            <span className="text-accent">★</span>
            <span>WUSE MARKET ABUJA</span>
            <span className="text-accent">★</span>
            <span>OIL MILL PORT HARCOURT</span>
            <span className="text-accent">★</span>
          </div>
        </div>

        {/* Track 2: Moving Right (Opposite Direction) - Styled identically to Track 1 */}
        <div className="py-3">
          <div className="ticker-track-right flex items-center gap-10 text-[11px] font-black tracking-widest uppercase text-muted/75">
            <span>COMPUTER VILLAGE IKEJA</span>
            <span className="text-accent">★</span>
            <span>AUTO PARTS NNEWI</span>
            <span className="text-accent">★</span>
            <span>OGBETE MAIN MARKET ENUGU</span>
            <span className="text-accent">★</span>
            <span>IDUMOTA WHOLESALE</span>
            <span className="text-accent">★</span>
            <span>JOS TERMINUS MARKET</span>
            <span className="text-accent">★</span>
            <span>KADUNA CENTRAL MARKET</span>
            <span className="text-accent">★</span>
            <span>THERMAL BLUETOOTH PRINTING</span>
            <span className="text-accent">★</span>
            <span>INSTANT WHATSAPP STATEMENTS</span>
            <span className="text-accent">★</span>
            <span>ROLE-GATED STAFF SECURITY</span>
            <span className="text-accent">★</span>
            <span>ACCURATE ACCRUAL DEBT TRACKING</span>
            <span className="text-accent">★</span>
            {/* Repeated for seamless loop */}
            <span>COMPUTER VILLAGE IKEJA</span>
            <span className="text-accent">★</span>
            <span>AUTO PARTS NNEWI</span>
            <span className="text-accent">★</span>
            <span>OGBETE MAIN MARKET ENUGU</span>
            <span className="text-accent">★</span>
            <span>IDUMOTA WHOLESALE</span>
            <span className="text-accent">★</span>
            <span>JOS TERMINUS MARKET</span>
            <span className="text-accent">★</span>
            <span>KADUNA CENTRAL MARKET</span>
            <span className="text-accent">★</span>
            <span>THERMAL BLUETOOTH PRINTING</span>
            <span className="text-accent">★</span>
          </div>
        </div>
      </div>
    </section>
  );
}
