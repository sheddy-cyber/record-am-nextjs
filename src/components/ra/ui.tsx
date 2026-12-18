"use client";

// Web versions of the phone app's building blocks (components/ui, forms):
// same sizes, radii and colour roles. Ink-filled primary buttons, petrol teal
// for "act here" accents, tone (not shadow) to separate surfaces.
import Link from "next/link";
import { forwardRef, useState, type ComponentProps, type ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

type Variant = "primary" | "accent" | "secondary" | "tinted" | "ghost" | "danger" | "danger-soft";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ra-ink text-ra-on-ink hover:opacity-90",
  accent: "bg-ra-brand text-white hover:bg-ra-brand-deep",
  secondary: "bg-ra-card text-ra-ink border border-ra-line hover:border-ra-line-strong",
  tinted: "bg-ra-paper-deep text-ra-ink hover:bg-ra-line-soft",
  ghost: "bg-transparent text-ra-ink hover:bg-ra-wash",
  danger: "bg-ra-red text-white hover:opacity-90",
  "danger-soft": "bg-ra-red-tint text-ra-red-text border border-ra-red-border hover:opacity-90",
};
const SIZES: Record<Size, string> = {
  sm: "min-h-[38px] px-[14px] text-[14px] rounded-[11px] gap-1.5",
  md: "min-h-12 px-5 text-[15.5px] rounded-[14px] gap-2",
  lg: "min-h-[54px] px-6 text-[16.5px] rounded-2xl gap-2",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", full = false) {
  return [
    "inline-flex items-center justify-center font-semibold tracking-[-0.2px] select-none",
    "transition-[transform,opacity,background-color,border-color] duration-150 active:scale-[0.97]",
    "disabled:opacity-40 disabled:pointer-events-none",
    VARIANTS[variant],
    SIZES[size],
    full ? "w-full" : "",
  ].join(" ");
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  loading?: boolean;
  icon?: IconName;
};

export function Button({ variant = "primary", size = "md", full, loading, icon, children, disabled, className = "", ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClass(variant, size, full)} ${className}`}
    >
      {loading ? <Spinner size={size === "sm" ? 15 : 18} /> : icon ? <Icon name={icon} size={size === "sm" ? 16 : 19} /> : null}
      <span className="truncate">{children}</span>
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  full,
  icon,
  children,
  className = "",
  external,
  ...rest
}: { href: string; variant?: Variant; size?: Size; full?: boolean; icon?: IconName; children: ReactNode; className?: string; external?: boolean } & Omit<ComponentProps<"a">, "href">) {
  const cls = `${buttonClass(variant, size, full)} ${className}`;
  const inner = (
    <>
      {icon ? <Icon name={icon} size={size === "sm" ? 16 : 19} /> : null}
      <span className="truncate">{children}</span>
    </>
  );
  if (external || href.startsWith("http") || href.startsWith("mailto:")) {
    return (
      <a href={href} className={cls} {...rest}>
        {inner}
      </a>
    );
  }
  return (
    <Link href={href} className={cls} {...rest}>
      {inner}
    </Link>
  );
}

// ─── Fields ──────────────────────────────────────────────────────────────────
export const inputClass =
  "w-full min-h-[52px] rounded-[14px] border bg-ra-card px-4 text-[16px] text-ra-ink placeholder:text-ra-pebble " +
  "outline-none transition-colors border-ra-line focus:border-ra-ink aria-[invalid=true]:border-ra-red disabled:bg-ra-paper-deep";

export function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
  className = "",
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={id} className="block text-[13.5px] font-medium text-ra-graphite mb-[7px] ml-0.5">
        {label}
        {required ? <span className="text-ra-brand-text"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[13px] text-ra-red-text mt-1.5 ml-0.5">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12.5px] text-ra-stone mt-1.5 ml-0.5">{hint}</p>
      ) : null}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, ComponentProps<"input">>(function TextInput({ className = "", ...rest }, ref) {
  return <input ref={ref} {...rest} className={`${inputClass} ${className}`} />;
});

/** Password field with the app's eye toggle. */
export function PasswordInput({ className = "", ...rest }: ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...rest} type={shown ? "text" : "password"} className={`${inputClass} pr-12 ${className}`} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-[10px] text-ra-stone hover:text-ra-ink"
      >
        <Icon name={shown ? "eye-off" : "eye"} size={19} />
      </button>
    </div>
  );
}

// ─── Notices, cards, badges ──────────────────────────────────────────────────
type Tone = "info" | "danger" | "success" | "warning" | "brand";
const TONES: Record<Tone, { box: string; icon: IconName }> = {
  info: { box: "bg-ra-paper-deep text-ra-graphite", icon: "info" },
  brand: { box: "bg-ra-brand-tint text-ra-brand-text", icon: "info" },
  danger: { box: "bg-ra-red-tint text-ra-red-text", icon: "alert-triangle" },
  success: { box: "bg-ra-green-tint text-ra-green-text", icon: "check" },
  warning: { box: "bg-ra-amber-tint text-ra-amber-text", icon: "alert-triangle" },
};

/** `icon={false}` shows the message with no icon. */
export function Notice({ tone = "info", icon, children, className = "" }: { tone?: Tone; icon?: IconName | false; children: ReactNode; className?: string }) {
  const t = TONES[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-[14px] p-3 text-[14px] leading-[19px] ${t.box} ${className}`}>
      {icon !== false && <Icon name={icon ?? t.icon} size={17} className="mt-[1px]" />}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

export function Card({ children, className = "", muted, as: As = "div" }: { children: ReactNode; className?: string; muted?: boolean; as?: "div" | "section" | "article" | "li" }) {
  return (
    <As className={`${muted ? "bg-ra-paper-deep" : "bg-ra-card border border-ra-line"} rounded-[18px] p-4 ${className}`}>
      {children}
    </As>
  );
}

const BADGES = {
  neutral: "bg-ra-paper-deep text-ra-graphite",
  brand: "bg-ra-brand-tint text-ra-brand-text",
  success: "bg-ra-green-tint text-ra-green-text",
  warning: "bg-ra-amber-tint text-ra-amber-text",
  danger: "bg-ra-red-tint text-ra-red-text",
  info: "bg-ra-blue-tint text-ra-blue-text",
  spark: "bg-ra-spark-tint text-ra-spark-text",
} as const;
export type BadgeTone = keyof typeof BADGES;

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-[3px] text-[12px] font-medium whitespace-nowrap ${BADGES[tone]}`}>
      {children}
    </span>
  );
}

/** Large-title heading, as on the app's screens. */
export function LargeTitle({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h1 className={`text-[30px] leading-[36px] font-semibold tracking-[-0.9px] text-ra-ink ${className}`}>{children}</h1>;
}

export function Overline({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[11.5px] font-medium tracking-[0.6px] uppercase text-ra-stone ${className}`}>{children}</p>;
}
