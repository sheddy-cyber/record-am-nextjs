// The public landing page, in the phone app's design: Geist, ink text, petrol
// teal where you act, marigold as the brand spark, surfaces separated by tone.
// Every feature named here is in the app today (see the phone app's screens).
import Link from "next/link";
import BrandMark from "@/components/ra/BrandMark";
import Icon, { type IconName } from "@/components/ra/Icon";
import { CONTACT_EMAIL, WHATSAPP_DISPLAY, emailFeedbackUrl, whatsappFeedbackUrl } from "@/config/contact";
import HomePreview from "./HomePreview";

const btn = {
  base: "inline-flex items-center justify-center gap-2 font-semibold tracking-[-0.2px] transition-[opacity,background-color,border-color,transform] duration-150 active:scale-[0.97]",
  lg: "min-h-[54px] px-6 text-[16.5px] rounded-2xl",
  primary: "bg-ra-ink text-ra-on-ink hover:opacity-90",
  secondary: "bg-ra-card text-ra-ink border border-ra-line hover:border-ra-line-strong",
};
export const buttonPrimary = `${btn.base} ${btn.lg} ${btn.primary}`;
export const buttonSecondary = `${btn.base} ${btn.lg} ${btn.secondary}`;

const wrap = "mx-auto w-full max-w-[1160px] px-5 sm:px-8";

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-[13.5px] font-semibold text-ra-brand-text mb-3">{children}</p>;
}
function Heading({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`text-[32px] sm:text-[42px] leading-[1.08] font-semibold tracking-[-1.4px] ${className}`}>{children}</h2>;
}

// ─── Hero ───────────────────────────────────────────────────────────────────

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className={`${wrap} grid grid-cols-1 lg:grid-cols-[1fr_auto] items-center gap-14 lg:gap-20 pt-10 sm:pt-16 pb-20 lg:pb-28`}>
        <div className="max-w-[600px]">
          <p className="inline-flex items-center gap-2 h-8 pl-2.5 pr-3.5 rounded-full bg-ra-paper-deep text-[13px] font-medium text-ra-graphite mb-7">
            <span className="w-2 h-2 rounded-full bg-ra-spark" />
            Invite-only while we test with a few shops
          </p>
          <h1 className="text-[44px] sm:text-[60px] lg:text-[68px] leading-[1.02] font-semibold tracking-[-2.4px]">
            Sales, stock, expenses? <span className="text-ra-brand-text whitespace-nowrap">Record am.</span>
          </h1>
          <p className="text-[18px] sm:text-[20px] leading-[1.5] text-ra-graphite mt-6 max-w-[520px]">
            The record book for Nigerian shops. Sell, track stock, know who owes you and close the day with the right cash, even when
            there&apos;s no network.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-9">
            <a href="#request-access" className={buttonPrimary}>
              Request access
              <Icon name="arrow-right" size={19} />
            </a>
            <Link href="/login" className={buttonSecondary}>
              Sign in to the web app
            </Link>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 mt-8 text-[14px] text-ra-graphite">
            {["Android app", "Web app on any computer", "Works offline"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <Icon name="check" size={16} className="text-ra-green-text" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative isolate flex justify-center lg:justify-end">
          <div className="absolute inset-x-[-12%] top-[8%] bottom-[8%] rounded-[56px] bg-ra-paper-deep -z-10" aria-hidden="true" />
          <HomePreview />
        </div>
      </div>
    </section>
  );
}

// ─── Features ───────────────────────────────────────────────────────────────

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "receipt",
    title: "Sell in seconds",
    body: "Add several items, give a discount, and take cash, transfer, POS or a mix. Part payments and credit go straight onto the customer's debt.",
  },
  {
    icon: "share",
    title: "Receipts for WhatsApp",
    body: "Every sale and debt payment has a clean receipt with your shop's name. Share it as a picture on WhatsApp or save it.",
  },
  {
    icon: "box",
    title: "Stock that keeps count",
    body: "Stock goes down with every sale. See what's running low or out before customers ask, scan barcodes to find products, and see every movement in Stock History.",
  },
  {
    icon: "credit-card",
    title: "Know who owes you",
    body: "Every customer debt and every payment against it. Send a reminder on WhatsApp and share a customer's statement as a PDF.",
  },
  {
    icon: "truck",
    title: "Suppliers and purchases",
    body: "Record what you buy and from whom, and what you still owe each supplier. Restocks keep your cost prices right.",
  },
  {
    icon: "cash",
    title: "Close the day",
    body: "Count the cash at closing. Record Am shows what should be in the drawer and keeps a note of anything short or over.",
  },
  {
    icon: "bar-chart",
    title: "See your profit",
    body: "Profit, margins, expenses and your best sellers, so you know which products really make you money.",
  },
  {
    icon: "users",
    title: "Your team, your rules",
    body: "Add staff as manager, cashier or auditor, and run more than one branch. Cashiers sell without ever seeing your cost prices.",
  },
  {
    icon: "mic",
    title: "Just say it",
    body: "Tap the mic and say what happened: a sale, an expense, a debt, a payment or new stock. Record Am fills it in for you to check.",
  },
];

const MORE = [
  "Expenses by category",
  "Damaged or expired stock",
  "Market list of what customers asked for",
  "Import sales or stock from Excel",
  "Print or share stock and product reports",
  "Light and dark mode",
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 bg-ra-card border-y border-ra-line">
      <div className={`${wrap} py-20 lg:py-28`}>
        <div className="max-w-[640px] mb-12 lg:mb-16">
          <Eyebrow>What it does</Eyebrow>
          <Heading>Everything the counter needs, in one place.</Heading>
          <p className="text-[17px] sm:text-[18px] leading-[1.55] text-ra-graphite mt-4">
            Built around how shops in Nigeria actually trade: quick sales, credit customers, cash at the end of the day.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {FEATURES.map((f) => (
            <article key={f.title} className="rounded-[22px] bg-ra-paper border border-ra-line p-6 sm:p-7">
              <span className="w-11 h-11 rounded-[14px] bg-ra-brand-tint text-ra-brand-text inline-flex items-center justify-center">
                <Icon name={f.icon} size={22} />
              </span>
              <h3 className="text-[18px] font-semibold tracking-[-0.4px] mt-5">{f.title}</h3>
              <p className="text-[15px] leading-[1.55] text-ra-graphite mt-2">{f.body}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 rounded-[22px] bg-ra-paper-deep p-6 sm:p-7">
          <p className="text-[15px] font-semibold mb-3">Also in the app</p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2.5">
            {MORE.map((m) => (
              <li key={m} className="flex items-center gap-2 text-[15px] text-ra-graphite">
                <Icon name="check-circle" size={18} className="text-ra-brand-text" />
                {m}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

// ─── Offline ────────────────────────────────────────────────────────────────

export function Offline() {
  return (
    <section className={`${wrap} py-20 lg:py-28 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center`}>
      <div>
        <Eyebrow>No network? No problem</Eyebrow>
        <Heading>Keep selling when the network drops.</Heading>
        <p className="text-[17px] sm:text-[18px] leading-[1.55] text-ra-graphite mt-4">
          Everything you record is saved on your phone first. When you&apos;re back online it syncs to your account by itself, and each record
          is counted once, never twice.
        </p>
        <ul className="mt-7 flex flex-col gap-3 text-[15.5px]">
          {[
            "Sales, stock, expenses and debts all work offline",
            "Your records are backed up to your account",
            "Staff on other phones see the same figures",
          ].map((t) => (
            <li key={t} className="flex items-start gap-2.5">
              <Icon name="check-circle" size={20} className="text-ra-green-text mt-0.5" />
              {t}
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-[28px] bg-ra-paper-deep p-5 sm:p-8" aria-hidden="true">
        <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden max-w-[420px] mx-auto">
          <div className="flex items-center gap-3 px-4 py-3.5 border-b border-ra-line bg-ra-amber-tint text-ra-amber-text">
            <Icon name="wifi-off" size={18} />
            <span className="text-[14px] font-medium">You&apos;re offline. Keep recording.</span>
          </div>
          <MiniRow icon="upload-cloud" tint="bg-ra-paper-deep text-ra-graphite" title="3 records not yet synced" detail="Will sync when you are back online" />
          <MiniRow icon="receipt" tint="bg-ra-brand-tint text-ra-brand-text" title="Sale · 2x Peak Milk 400g" detail="Saved on this phone · 11:20 AM" amount="₦2,000" />
          <MiniRow icon="minus-circle" tint="bg-ra-amber-tint text-ra-amber-text" title="Expense · Transport" detail="Saved on this phone · 11:02 AM" amount="₦1,500" last />
        </div>
        <div className="mt-4 rounded-[16px] bg-ra-card border border-ra-line max-w-[420px] mx-auto px-4 py-3 flex items-center gap-2.5 text-[14px] font-medium text-ra-green-text">
          <Icon name="check-circle" size={18} /> Back online · everything synced
        </div>
      </div>
    </section>
  );
}

function MiniRow({ icon, tint, title, detail, amount, last }: { icon: IconName; tint: string; title: string; detail: string; amount?: string; last?: boolean }) {
  return (
    <div className={`flex items-center gap-3 px-4 py-3.5 ${last ? "" : "border-b border-ra-line"}`}>
      <span className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center ${tint}`}>
        <Icon name={icon} size={18} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14.5px] font-medium truncate">{title}</span>
        <span className="block text-[12.5px] text-ra-stone truncate">{detail}</span>
      </span>
      {amount ? <span className="text-[14.5px] font-semibold ra-num">{amount}</span> : null}
    </div>
  );
}

// ─── Web app ────────────────────────────────────────────────────────────────

const WEB = [
  { icon: "home" as IconName, text: "Today's sales, profit and alerts" },
  { icon: "receipt" as IconName, text: "Record, edit and delete sales" },
  { icon: "file-text" as IconName, text: "Receipts to save, share or print" },
  { icon: "box" as IconName, text: "Stock, restocks and new products" },
  { icon: "credit-card" as IconName, text: "Customer debts and payments" },
  { icon: "minus-circle" as IconName, text: "Expenses" },
];

export function WebApp() {
  return (
    <section id="web-app" className="scroll-mt-16 bg-ra-hero text-white">
      <div className={`${wrap} py-20 lg:py-28 grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-20 items-center`}>
        <div>
          <p className="text-[13.5px] font-semibold text-ra-spark mb-3">On your computer too</p>
          <h2 className="text-[32px] sm:text-[42px] leading-[1.08] font-semibold tracking-[-1.4px]">The same records, on a bigger screen.</h2>
          <p className="text-[17px] sm:text-[18px] leading-[1.55] text-white/75 mt-4">
            Approved accounts can use Record Am in any browser and install it like an app. It works with the same account and the same records
            as your phone, and it keeps working offline too.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-8">
            <Link href="/login" className={`${btn.base} ${btn.lg} bg-white text-[#001219] hover:opacity-90`}>
              Sign in to the web app
            </Link>
            <a href="#request-access" className={`${btn.base} ${btn.lg} border border-white/25 text-white hover:border-white/50`}>
              Request access
            </a>
          </div>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {WEB.map((w) => (
            <li key={w.text} className="rounded-[18px] bg-white/[0.06] border border-white/10 px-4 py-4 flex items-center gap-3 text-[15px]">
              <span className="w-9 h-9 rounded-[11px] bg-white/10 inline-flex items-center justify-center shrink-0 [--ra-icon-cut:#001219]">
                <Icon name={w.icon} size={18} />
              </span>
              {w.text}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ─── FAQ ────────────────────────────────────────────────────────────────────

const FAQS = [
  {
    q: "Does it work without internet?",
    a: "Yes. Sales, stock, expenses and debts are saved on your device first and sync to your account when you're back online. Nothing is lost if the network drops, and nothing is counted twice.",
  },
  {
    q: "How do I get Record Am?",
    a: "Record Am is invite-only while it's being tested. Request access on WhatsApp, by email or with the form below. I review every request myself, then send you the Android app or approve your account for the web app.",
  },
  {
    q: "Is my business data private?",
    a: "Your records are only visible to you and the staff you add, and staff only see what their role allows. Cashiers, for example, never see your cost prices. Signing out of the web app removes your records from that browser.",
  },
  {
    q: "Can I use it for more than one shop?",
    a: "Yes. Add branches, and each one keeps its own stock, sales and daily cash. You can switch between them; staff work in the branch you assign them to.",
  },
  {
    q: "Can my staff use it?",
    a: "Yes. Add them as a manager, cashier or auditor. Each person signs in with their own account and only sees what their role allows.",
  },
  {
    q: "Does it cost anything?",
    a: "The test version of the Android app is free. It's given to shops whose request for access is approved.",
  },
  {
    q: "How do I share feedback?",
    a: "On WhatsApp or by email, using the contacts at the bottom of this page. Feedback from testers shapes what gets built next.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 bg-ra-card border-b border-ra-line">
      <div className={`${wrap} py-20 lg:py-28 grid grid-cols-1 lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-20`}>
        <div>
          <Eyebrow>Questions</Eyebrow>
          <Heading>Good to know.</Heading>
        </div>
        <div className="rounded-[22px] border border-ra-line overflow-hidden bg-ra-paper">
          {FAQS.map((f, i) => (
            <details key={f.q} className={`group ${i < FAQS.length - 1 ? "border-b border-ra-line" : ""}`}>
              <summary className="flex items-center justify-between gap-4 px-5 sm:px-6 py-5 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-ra-wash">
                <span className="text-[16.5px] font-semibold tracking-[-0.3px]">{f.q}</span>
                <Icon name="chevron-down" size={18} className="text-ra-stone transition-transform group-open:rotate-180" />
              </summary>
              <p className="px-5 sm:px-6 pb-5 -mt-1 text-[15.5px] leading-[1.6] text-ra-graphite">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── Footer ─────────────────────────────────────────────────────────────────

export function Footer() {
  return (
    <footer className={`${wrap} py-12`}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-8 pb-8 border-b border-ra-line">
        <div className="flex items-center gap-3">
          <BrandMark size={36} />
          <div>
            <p className="text-[17px] font-semibold tracking-[-0.3px]">Record Am</p>
            <p className="text-[13.5px] text-ra-stone">Sales, stock, expenses? Record am!</p>
          </div>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-2 text-[14.5px] font-medium text-ra-graphite">
          <a href="#features" className="hover:text-ra-ink">
            Features
          </a>
          <a href="#faq" className="hover:text-ra-ink">
            FAQ
          </a>
          <Link href="/login" className="hover:text-ra-ink">
            Sign in
          </Link>
          <a href="#request-access" className="hover:text-ra-ink">
            Request access
          </a>
        </nav>
      </div>
      <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13.5px] text-ra-stone">
        <span>© {new Date().getFullYear()} Record Am · Invite-only test</span>
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <a href={whatsappFeedbackUrl()} target="_blank" rel="noopener noreferrer" className="hover:text-ra-ink">
            WhatsApp {WHATSAPP_DISPLAY}
          </a>
          <a href={emailFeedbackUrl()} className="hover:text-ra-ink">
            {CONTACT_EMAIL}
          </a>
          <span>
            Made by{" "}
            <a href="https://krisshedrach.dev" target="_blank" rel="noopener noreferrer" className="text-ra-brand-text hover:underline">
              Kris Shedrach
            </a>
          </span>
        </span>
      </div>
    </footer>
  );
}
