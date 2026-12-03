// The phone app's Home screen, drawn with the app's own colours, type and
// icons (app/(app)/(tabs)/_dashboard.tsx): date and greeting, branch, today's
// sales with kobo, the four quick actions, Needs attention, Recent activity
// and the tab bar with the voice key. Sample figures for a sample shop.
// It follows the visitor's light or dark theme, like the app.
import Icon, { type IconName } from "@/components/ra/Icon";

const AVATAR_TONES = [
  "bg-ra-brand-tint text-ra-brand-text",
  "bg-ra-green-tint text-ra-green-text",
  "bg-ra-blue-tint text-ra-blue-text",
  "bg-ra-amber-tint text-ra-amber-text",
];

const ACTIONS: { icon: IconName; label: string; primary?: boolean }[] = [
  { icon: "receipt", label: "Sell", primary: true },
  { icon: "box", label: "Add stock" },
  { icon: "cash", label: "Expense" },
  { icon: "user", label: "Debt" },
];

const ACTIVITY = [
  { name: "Ngozi Okafor", detail: "2x Rice 50kg, 1x Oil · 10:32 AM", amount: "+₦98,000", note: "Transfer", tone: 0 },
  { name: "Emeka Nwosu", detail: "Debt payment · 10:05 AM", amount: "+₦20,000", note: "Cash", tone: 1, green: true },
  { name: "Bola Adeyemi", detail: "6x Peak Milk 400g · 9:48 AM", amount: "+₦6,000", note: "Owes ₦6,000", tone: 3, owes: true },
];

export default function HomePreview() {
  return (
    <div
      className="relative w-[300px] sm:w-[320px] rounded-[52px] bg-[#0b1114] p-[10px] shadow-[0_40px_80px_-30px_rgba(0,18,25,0.45),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
      aria-label="The Record Am Home screen: today's sales, quick actions, things that need attention and recent activity"
      role="img"
    >
      <div className="relative h-[620px] sm:h-[660px] rounded-[42px] overflow-hidden bg-ra-paper text-ra-ink" aria-hidden="true">
        {/* Status bar */}
        <div className="flex items-center justify-between px-7 pt-3.5 text-[12.5px] font-semibold ra-num">
          <span>9:41</span>
          <span className="absolute left-1/2 -translate-x-1/2 top-2.5 w-[92px] h-[26px] rounded-full bg-[#0b1114]" />
          <span className="flex items-center gap-1.5">
            <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
              <rect x="0" y="7" width="3" height="4" rx="1" />
              <rect x="4.5" y="5" width="3" height="6" rx="1" />
              <rect x="9" y="2.5" width="3" height="8.5" rx="1" />
              <rect x="13.5" y="0" width="3" height="11" rx="1" />
            </svg>
            <svg width="23" height="11" viewBox="0 0 23 11" fill="none">
              <rect x="0.5" y="0.5" width="19" height="10" rx="3" stroke="currentColor" opacity="0.45" />
              <rect x="2" y="2" width="13" height="7" rx="1.6" fill="currentColor" />
              <path d="M21 4v3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
            </svg>
          </span>
        </div>

        <div className="px-[18px] pt-4">
          {/* Header */}
          <div className="flex items-start gap-2.5">
            <div className="flex-1 min-w-0">
              <p className="text-[11.5px] font-medium text-ra-stone">Saturday, 13 December</p>
              <p className="text-[22px] sm:text-[24px] leading-[28px] font-semibold tracking-[-0.7px] mt-0.5">Good morning, Ada</p>
            </div>
            <span className="w-8 h-8 rounded-full border border-ra-line bg-ra-card inline-flex items-center justify-center mt-0.5">
              <Icon name="bell" size={16} />
            </span>
            <span className="w-8 h-8 rounded-[10px] bg-ra-brand text-white text-[11.5px] font-semibold inline-flex items-center justify-center mt-0.5">
              CP
            </span>
          </div>
          <span className="mt-2 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-ra-paper-deep text-[11px] font-medium text-ra-graphite">
            <Icon name="map-pin" size={11} /> Main Branch <Icon name="chevron-down" size={11} />
          </span>

          {/* Sales today */}
          <div className="mt-4">
            <p className="flex items-center justify-between text-[12px] font-medium text-ra-graphite">
              Sales today <Icon name="eye" size={14} className="text-ra-stone" />
            </p>
            <p className="text-[38px] leading-[44px] font-semibold tracking-[-1.1px] ra-num">
              ₦148,500<span className="text-[21px] text-ra-stone tracking-[-0.3px]">.00</span>
            </p>
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-ra-graphite ra-num">
              14 sales <Sep /> <span className="text-ra-green-text">+₦31,250 profit</span> <Sep /> ₦4,500 spent
            </p>
          </div>

          {/* Quick actions */}
          <div className="grid grid-cols-4 gap-2 mt-4">
            {ACTIONS.map((a) => (
              <span
                key={a.label}
                className={`h-[68px] rounded-[17px] flex flex-col items-center justify-center gap-1.5 ${
                  a.primary ? "bg-ra-ink text-ra-on-ink" : "bg-ra-card border border-ra-line"
                }`}
              >
                <Icon name={a.icon} size={19} />
                <span className="text-[11px] font-semibold tracking-[-0.2px]">{a.label}</span>
              </span>
            ))}
          </div>

          {/* Needs attention */}
          <p className="text-[14px] font-semibold tracking-[-0.3px] mt-5 mb-2">Needs attention</p>
          <div className="rounded-[15px] bg-ra-card border border-ra-line overflow-hidden">
            <AttentionRow icon="alert-circle" tone="bg-ra-red-tint text-ra-red-text" title="2 products are out of stock" detail="Restock before customers ask" />
            <AttentionRow icon="clock" tone="bg-ra-paper-deep text-ra-graphite" title="Money owed to you" detail="₦86,000 outstanding" last />
          </div>

          {/* Recent activity */}
          <p className="flex items-baseline justify-between mt-5 mb-2">
            <span className="text-[14px] font-semibold tracking-[-0.3px]">Recent activity</span>
            <span className="text-[12px] font-medium text-ra-brand-text">See all</span>
          </p>
          <div className="rounded-[15px] bg-ra-card border border-ra-line overflow-hidden">
            {ACTIVITY.map((a, i) => (
              <div key={a.name} className={`flex items-center gap-2.5 px-3 py-2.5 ${i < ACTIVITY.length - 1 ? "border-b border-ra-line" : ""}`}>
                <span className={`w-[30px] h-[30px] rounded-full text-[11px] font-semibold inline-flex items-center justify-center ${AVATAR_TONES[a.tone]}`}>
                  {a.name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[12.5px] font-medium truncate">{a.name}</span>
                  <span className="block text-[10.5px] text-ra-stone truncate">{a.detail}</span>
                </span>
                <span className="text-right">
                  <span className={`block text-[12.5px] font-semibold ra-num ${a.green ? "text-ra-green-text" : ""}`}>{a.amount}</span>
                  <span className={`block text-[10.5px] ${a.owes ? "text-ra-red-text" : "text-ra-stone"}`}>{a.note}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Tab bar */}
        <div className="absolute inset-x-0 bottom-0 bg-ra-card border-t border-ra-line-strong pt-1.5 pb-5 flex items-start [--ra-icon-cut:var(--ra-card)]">
          <Tab icon="home-fill" label="Home" active />
          <Tab icon="box" label="Stock" />
          <span className="flex-1 flex justify-center">
            <span className="w-11 h-11 rounded-full bg-ra-ink text-ra-on-ink inline-flex items-center justify-center shadow-[0_4px_10px_rgba(0,18,25,0.18)]">
              <Icon name="mic" size={20} />
            </span>
          </span>
          <Tab icon="receipt" label="Sales" />
          <Tab icon="grid" label="More" />
        </div>
      </div>
    </div>
  );
}

function Sep() {
  return <span className="w-[3px] h-[3px] rounded-full bg-ra-pebble" />;
}

function AttentionRow({ icon, tone, title, detail, last }: { icon: IconName; tone: string; title: string; detail: string; last?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 px-3 py-2.5 ${last ? "" : "border-b border-ra-line"}`}>
      <span className={`w-7 h-7 rounded-full inline-flex items-center justify-center ${tone}`}>
        <Icon name={icon} size={15} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[12.5px] font-medium truncate">{title}</span>
        <span className="block text-[10.5px] text-ra-stone truncate">{detail}</span>
      </span>
      <Icon name="chevron-right" size={13} className="text-ra-pebble" />
    </div>
  );
}

function Tab({ icon, label, active }: { icon: IconName; label: string; active?: boolean }) {
  return (
    <span className={`flex-1 h-11 flex flex-col items-center justify-center ${active ? "text-ra-ink" : "text-ra-stone"}`}>
      <Icon name={icon} size={21} />
      <span className="text-[9.5px] font-medium mt-0.5">{label}</span>
    </span>
  );
}
