"use client";

// The phone's charts (components/charts): dashed grid, value axis on the left,
// a line with a soft fill (profit dashed), plain bars, a donut with a centre
// figure. Drawn to fit the card; long periods scroll sideways as on the phone.
// Each point and bar has a title, so hovering shows its exact figure.
import { useEffect, useId, useRef, useState } from "react";
import { CURRENCY_SYMBOL } from "@/lib/shared/constants";

export const CHART_COLORS = ["var(--ra-chart-1)", "var(--ra-chart-2)", "var(--ra-chart-3)", "var(--ra-chart-4)", "var(--ra-chart-5)", "var(--ra-chart-6)"];

/** ₦0, ₦850, ₦12k, ₦1.4M: the phone's axis labels. */
export const shortMoney = (v: number) => {
  if (v === 0) return `${CURRENCY_SYMBOL}0`;
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1_000_000) return `${sign}${CURRENCY_SYMBOL}${(a / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${sign}${CURRENCY_SYMBOL}${(a / 1_000).toFixed(0)}k`;
  return `${sign}${CURRENCY_SYMBOL}${Math.round(a)}`;
};

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const PAD = { left: 44, right: 16, top: 16, bottom: 32 };
const GRID = 3;
const HEIGHT = 220;

function Axis({ max, format }: { max: number; format: (v: number) => string }) {
  const chartH = HEIGHT - PAD.top - PAD.bottom;
  return (
    <svg width={PAD.left} height={HEIGHT} className="shrink-0" aria-hidden>
      {Array.from({ length: GRID + 1 }, (_, i) => (
        <text key={i} x={PAD.left - 8} y={PAD.top + (chartH / GRID) * i + 4} fontSize={11} fill="var(--ra-stone)" textAnchor="end">
          {format(max - (max / GRID) * i)}
        </text>
      ))}
    </svg>
  );
}

function Grid({ width }: { width: number }) {
  const chartH = HEIGHT - PAD.top - PAD.bottom;
  return (
    <>
      {Array.from({ length: GRID + 1 }, (_, i) => {
        const y = PAD.top + (chartH / GRID) * i;
        return <line key={i} x1={0} y1={y} x2={width} y2={y} stroke="var(--ra-line)" strokeWidth={1} strokeDasharray={i === GRID ? undefined : "2 4"} />;
      })}
    </>
  );
}

export interface Point {
  label: string;
  value: number;
  secondaryValue?: number;
  /** Shown on hover. */
  title?: string;
}

export function LineChart({ data, color = "var(--ra-ink)", secondaryColor = "var(--ra-chart-1)", showSecondary, format = shortMoney, label }: { data: Point[]; color?: string; secondaryColor?: string; showSecondary?: boolean; format?: (v: number) => string; label: string }) {
  const id = useId().replace(/:/g, "");
  const [ref, width] = useWidth<HTMLDivElement>();
  if (!data.length) return null;
  const max = Math.max(...data.flatMap((d) => [d.value, d.secondaryValue ?? 0]), 1);
  const inner = 16;
  const scrollW = Math.max(width - PAD.left - PAD.right, data.length * 34 + inner * 2);
  const chartW = scrollW - inner * 2;
  const chartH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => inner + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
  const y = (v: number) => PAD.top + chartH - (Math.max(0, v) / max) * chartH;
  const path = (key: "value" | "secondaryValue") => data.map((d, i) => `${i ? "L" : "M"} ${x(i)} ${y(key === "value" ? d.value : (d.secondaryValue ?? 0))}`).join(" ");
  const area = (key: "value" | "secondaryValue") => `${path(key)} L ${x(data.length - 1)} ${PAD.top + chartH} L ${x(0)} ${PAD.top + chartH} Z`;
  const every = Math.ceil(data.length / Math.max(1, Math.floor(scrollW / 56)));

  return (
    <div ref={ref} className="flex w-full" role="img" aria-label={label}>
      {width > 0 && (
        <>
          <Axis max={max} format={format} />
          <div className="overflow-x-auto flex-1">
            <svg width={scrollW + PAD.right} height={HEIGHT}>
              <defs>
                <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={color} stopOpacity="0.15" />
                  <stop offset="1" stopColor={color} stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={secondaryColor} stopOpacity="0.12" />
                  <stop offset="1" stopColor={secondaryColor} stopOpacity="0" />
                </linearGradient>
              </defs>
              <Grid width={scrollW + PAD.right} />
              {data.length > 1 && (
                <>
                  <path d={area("value")} fill={`url(#${id}a)`} />
                  {showSecondary && <path d={area("secondaryValue")} fill={`url(#${id}b)`} />}
                  <path d={path("value")} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  {showSecondary && <path d={path("secondaryValue")} fill="none" stroke={secondaryColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 3" />}
                </>
              )}
              {data.map((d, i) => (
                <g key={i}>
                  {/* A wide invisible strip per day, so hovering anywhere near it shows the figure. */}
                  <rect x={x(i) - chartW / Math.max(1, data.length - 1) / 2} y={PAD.top} width={Math.max(8, chartW / Math.max(1, data.length - 1))} height={chartH} fill="transparent">
                    <title>{d.title ?? `${d.label}: ${format(d.value)}`}</title>
                  </rect>
                  {(data.length <= 8 || i === data.length - 1) && <circle cx={x(i)} cy={y(d.value)} r={3.5} fill="var(--ra-card)" stroke={color} strokeWidth={2} pointerEvents="none" />}
                  {(i % every === 0 || i === data.length - 1) && (
                    <text x={x(i)} y={HEIGHT - PAD.bottom + 18} fontSize={11} fill="var(--ra-stone)" textAnchor="middle">
                      {d.label}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

export function BarChart({ data, color = "var(--ra-pebble)", format = shortMoney, label }: { data: Point[]; color?: string; format?: (v: number) => string; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.value), 1);
  const scrollW = Math.max(width - PAD.left - PAD.right, data.length * 30);
  const group = scrollW / data.length;
  const barW = Math.min(group * 0.6, 36);
  const chartH = HEIGHT - PAD.top - PAD.bottom;
  const every = Math.ceil(data.length / Math.max(1, Math.floor(scrollW / 56)));
  return (
    <div ref={ref} className="flex w-full" role="img" aria-label={label}>
      {width > 0 && (
        <>
          <Axis max={max} format={format} />
          <div className="overflow-x-auto flex-1">
            <svg width={scrollW + PAD.right} height={HEIGHT}>
              <Grid width={scrollW + PAD.right} />
              {data.map((d, i) => {
                const h = Math.max((d.value / max) * chartH, d.value > 0 ? 2 : 0);
                const cx = i * group + group / 2;
                return (
                  <g key={i}>
                    <rect x={cx - barW / 2} y={PAD.top + chartH - h} width={barW} height={h} rx={Math.min(4, barW / 3)} fill={color} />
                    <rect x={i * group} y={PAD.top} width={group} height={chartH} fill="transparent">
                      <title>{d.title ?? `${d.label}: ${format(d.value)}`}</title>
                    </rect>
                    {(i % every === 0 || i === data.length - 1) && (
                      <text x={cx} y={HEIGHT - PAD.bottom + 18} fontSize={11} fill="var(--ra-stone)" textAnchor="middle">
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

export function DonutChart({ data, size = 176, thickness = 22, centerLabel, centerSubLabel }: { data: { label: string; value: number; color: string }[]; size?: number; thickness?: number; centerLabel?: string; centerSubLabel?: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return null;
  const c = size / 2;
  const r = (size - thickness) / 2;
  const sweeps = data.map((d) => Math.min((d.value / total) * 360, 359.99));
  const slices = data.map((d, i) => {
    const start = -90 + sweeps.slice(0, i).reduce((s, x) => s + x, 0);
    const a0 = (start * Math.PI) / 180;
    const a1 = ((start + sweeps[i]) * Math.PI) / 180;
    return { ...d, d: `M ${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} A ${r} ${r} 0 ${sweeps[i] > 180 ? 1 : 0} 1 ${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)}` };
  });
  return (
    <svg width={size} height={size} role="img" aria-label={`${centerLabel ?? ""} ${centerSubLabel ?? ""}`.trim()}>
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--ra-line)" strokeWidth={thickness} opacity={0.5} />
      {slices.map((s, i) => (
        <path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={thickness}>
          <title>{s.label}</title>
        </path>
      ))}
      {centerLabel && (
        <text x={c} y={c + 2} fontSize={20} fontWeight={600} fill="var(--ra-ink)" textAnchor="middle">
          {centerLabel}
        </text>
      )}
      {centerSubLabel && (
        <text x={c} y={c + 20} fontSize={12} fill="var(--ra-stone)" textAnchor="middle">
          {centerSubLabel}
        </text>
      )}
    </svg>
  );
}
