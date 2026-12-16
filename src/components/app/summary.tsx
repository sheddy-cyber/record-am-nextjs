"use client";

// Web versions of the phone's account pieces (components/counterparty): a
// large headline figure, a quiet stat strip, a search box, grouped records
// with tinted icons and a "nothing here" card. Shared by screens so they
// read the same as on the phone.
import Icon, { type IconName } from "@/components/ra/Icon";
import { naira } from "@/lib/format";

/** Large headline figure, as "Sales today" on Home. */
export function AccountTotal({ label, amount, display, note, className = "" }: { label: string; amount?: number; display?: string; note?: React.ReactNode; className?: string }) {
  return (
    <div className={`mt-1 ${className}`}>
      <p className="text-[14px] font-medium text-ra-graphite">{label}</p>
      <p className="text-[38px] sm:text-[42px] leading-[1.1] font-semibold tracking-[-1.4px] ra-num truncate mt-0.5">{display ?? naira(amount ?? 0)}</p>
      {note ? <p className="mt-1 text-[14px] font-medium text-ra-graphite ra-num">{note}</p> : null}
    </div>
  );
}

export type Stat = { label: string; value: string; tone?: "danger" | "success" };

/** Two to four figures in one row, divided by hairlines. */
export function StatStrip({ stats, loading, className = "" }: { stats: Stat[]; loading?: boolean; className?: string }) {
  return (
    <div className={`flex rounded-[18px] bg-ra-card border border-ra-line overflow-hidden ${className}`}>
      {stats.map((s, i) => (
        <div key={s.label} className={`flex-1 min-w-0 py-3 px-3.5 ${i > 0 ? "border-l border-ra-line" : ""}`}>
          <p className="text-[12px] text-ra-stone truncate">{s.label}</p>
          {loading ? (
            <span className="block mt-1.5 h-[18px] w-16 rounded-[6px] bg-ra-paper-deep animate-pulse" />
          ) : (
            <p
              className={`mt-[3px] text-[15.5px] font-semibold tracking-[-0.2px] ra-num truncate ${
                s.tone === "danger" ? "text-ra-red-text" : s.tone === "success" ? "text-ra-green-text" : ""
              }`}
            >
              {s.value}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * The headline figure and its stat strip. Stacked on phones; side by side on
 * wide screens, the figure on the left and the strip on the right.
 */
export function SummaryBand({ total, stats, className = "" }: { total: React.ReactNode; stats?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-[18px] xl:flex-row xl:items-end xl:justify-between xl:gap-10 ${className}`}>
      <div className="min-w-0 xl:flex-1">{total}</div>
      {stats ? <div className="xl:w-[560px] xl:shrink-0">{stats}</div> : null}
    </div>
  );
}

/** Search and filters in one row on wide screens, stacked on phones. */
export function Toolbar({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-2.5 xl:flex-row xl:items-center xl:gap-3 ${className}`}>{children}</div>;
}

/** Column headings over a list, shown on wide screens only. */
export function ListColumns({ columns, className = "" }: { columns: { label: string; align?: "right" }[]; className?: string }) {
  return (
    <div className={`hidden xl:grid gap-3 px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.6px] text-ra-stone border-b border-ra-line ${className}`}>
      {columns.map((c, i) => (
        <span key={i} className={c.align === "right" ? "text-right" : ""}>
          {c.label}
        </span>
      ))}
    </div>
  );
}

/** The phone's search bar: a magnifier, the field and a clear button. */
export function SearchBox({ value, onChange, placeholder, className = "", autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string; autoFocus?: boolean }) {
  return (
    <div className={`relative flex-1 min-w-0 ${className}`}>
      <Icon name="search" size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ra-stone pointer-events-none" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full h-[46px] rounded-[14px] bg-ra-card border border-ra-line pl-10 pr-10 text-[15px] text-ra-ink placeholder:text-ra-pebble outline-none focus:border-ra-ink [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-[10px] text-ra-stone hover:text-ra-ink">
          <Icon name="x-circle" size={16} />
        </button>
      ) : null}
    </div>
  );
}

/** Square icon button beside a search box (filters). */
export function FilterButton({ active, onClick, label, icon = "sliders" }: { active?: boolean; onClick: () => void; label: string; icon?: IconName }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`w-[46px] h-[46px] shrink-0 inline-flex items-center justify-center rounded-[14px] border transition-colors ${
        active ? "bg-ra-ink border-ra-ink text-ra-on-ink" : "bg-ra-card border-ra-line text-ra-ink hover:border-ra-line-strong"
      }`}
    >
      <Icon name={icon} size={19} />
    </button>
  );
}

export type Tint = "brand" | "green" | "blue" | "amber" | "plum" | "neutral" | "red";
export const TINT: Record<Tint, string> = {
  brand: "bg-ra-brand-tint text-ra-brand-text",
  green: "bg-ra-green-tint text-ra-green-text",
  blue: "bg-ra-blue-tint text-ra-blue-text",
  amber: "bg-ra-amber-tint text-ra-amber-text",
  plum: "bg-ra-plum-tint text-ra-plum",
  neutral: "bg-ra-paper-deep text-ra-graphite",
  red: "bg-ra-red-tint text-ra-red-text",
};

// Lines cut into filled glyphs take the box's own colour.
const TINT_BG: Record<Tint, string> = {
  brand: "var(--ra-brand-tint)",
  green: "var(--ra-green-tint)",
  blue: "var(--ra-blue-tint)",
  amber: "var(--ra-amber-tint)",
  plum: "var(--ra-plum-tint)",
  neutral: "var(--ra-paper-deep)",
  red: "var(--ra-red-tint)",
};

export function IconBox({ icon, tint = "brand", size = 36, glyph = 17 }: { icon: IconName; tint?: Tint; size?: number; glyph?: number }) {
  return (
    <span style={{ width: size, height: size, ["--ra-icon-cut" as string]: TINT_BG[tint] }} className={`rounded-[11px] inline-flex items-center justify-center shrink-0 ${TINT[tint]}`}>
      <Icon name={icon} size={glyph} />
    </span>
  );
}

/** A card holding rows divided by hairlines. */
export function RecordGroup({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <ul className={`rounded-[18px] bg-ra-card border border-ra-line overflow-hidden ${className}`}>{children}</ul>;
}

/** One record in a group: tinted icon, two lines, amount and a status. */
export function RecordRow({
  icon,
  tint = "brand",
  title,
  detail,
  extra,
  amount,
  status,
  onClick,
  href,
  right,
}: {
  icon: IconName;
  tint?: Tint;
  title: React.ReactNode;
  detail: React.ReactNode;
  extra?: { text: string; tone?: "danger" } | null;
  amount?: string;
  status?: { label: string; tone: "danger" | "success" | "muted" | "warning" } | null;
  onClick?: () => void;
  href?: string;
  right?: React.ReactNode;
}) {
  const statusClass =
    status?.tone === "danger" ? "text-ra-red-text" : status?.tone === "success" ? "text-ra-green-text" : status?.tone === "warning" ? "text-ra-amber-text" : "text-ra-stone";
  const inner = (
    <>
      <IconBox icon={icon} tint={tint} />
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium tracking-[-0.15px] truncate">{title}</span>
        <span className="block text-[12.5px] text-ra-stone truncate">{detail}</span>
        {extra ? <span className={`block text-[12.5px] truncate ${extra.tone === "danger" ? "text-ra-red-text" : "text-ra-stone"}`}>{extra.text}</span> : null}
      </span>
      {right ?? (
        <span className="text-right shrink-0 max-w-[150px]">
          {amount ? <span className="block text-[15px] font-semibold ra-num tracking-[-0.2px] truncate">{amount}</span> : null}
          {status ? <span className={`block text-[12px] font-medium mt-0.5 truncate ${statusClass}`}>{status.label}</span> : null}
        </span>
      )}
    </>
  );
  const cls = "w-full flex items-center gap-3 px-3.5 py-3 text-left min-h-[62px]";
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      {href ? (
        <a href={href} className={`${cls} hover:bg-ra-wash`}>
          {inner}
        </a>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={`${cls} hover:bg-ra-wash`}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}

/** A quiet card for "nothing here". */
export function RecordsEmpty({ icon, title, text, action }: { icon: IconName; title: string; text: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-[18px] bg-ra-card border border-ra-line flex flex-col items-center text-center py-6 px-6">
      <IconBox icon={icon} tint="neutral" size={40} glyph={18} />
      <p className="mt-2.5 text-[14px] font-medium">{title}</p>
      <p className="mt-0.5 text-[12.5px] leading-[17px] text-ra-stone max-w-[360px]">{text}</p>
      {action ? <div className="mt-3.5">{action}</div> : null}
    </div>
  );
}

/** Small grey line under a list. */
export function SectionNote({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`mt-2 px-1 text-[12px] leading-[17px] text-ra-stone ${className}`}>{children}</p>;
}

/** Heading above a day's records with that day's total. */
export function DayHeader({ label, total }: { label: string; total?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 mb-2">
      <h3 className="text-[13px] font-semibold text-ra-graphite">{label}</h3>
      {total ? <span className="text-[13px] font-semibold text-ra-graphite ra-num">{total}</span> : null}
    </div>
  );
}

/** "Today · 3 Dec 2026", "Yesterday · …" or "Monday · 1 Dec 2026", as the phone's day headers. */
export function dayHeading(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  const date = new Date(y, m - 1, d);
  const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today · ${long}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday · ${long}`;
  return `${new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(date)} · ${long}`;
}
