"use client";

import { useState } from "react";
import Link from "next/link";
import { useBusiness } from "@/components/app/Business";
import { BarChart, CHART_COLORS, DonutChart, LineChart, shortMoney } from "@/components/app/Charts";
import { PageHeader } from "@/components/app/Page";
import { CustomDatesSheet } from "@/components/app/DateRangeFilter";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Notice } from "@/components/ra/ui";
import { naira } from "@/lib/format";
import { customDays, customRange, fetchAnalytics, rangeLabel, rangeOptions, trendByMonth, useRange } from "@/lib/data/analytics";
import { useLoader } from "@/lib/data/useLoader";

// The phone adds two more colours for expense categories.
const EXPENSE_COLORS = [...CHART_COLORS, "#B5577A", "#4E9184"];
const whole = (n: number) => Math.round(n).toLocaleString("en-NG");
const money = (n: number, sign = false) => `${n < 0 ? "-" : sign && n > 0 ? "+" : ""}${naira(Math.abs(n))}`;
const pct = (n: number, digits = 0) => `${n.toFixed(digits)}%`;

/** The phone's Analytics screen (owners only): revenue, where the money went, trends, best sellers and expenses. */
export default function AnalyticsPage() {
  const b = useBusiness();
  const isOwner = b.role === "owner";
  const [range, setRange] = useRange();
  const a = useLoader(isOwner && b.productsReady ? `analytics:${b.branch.id}:${range}` : null, () => fetchAnalytics(b.business.id, b.branch.id, range, b.products));
  const [choosingDates, setChoosingDates] = useState(false);

  if (!isOwner)
    return (
      <>
        <PageHeader title="Analytics" />
        <Notice tone="info">Sales trends, profit and business insights are for the owner only.</Notice>
      </>
    );

  const s = a.data?.summary;
  const revenue = s?.total_revenue ?? 0;
  const net = s?.net_profit ?? 0;
  const growth = s?.revenue_growth ?? 0;
  const markup = (s?.historical_stock_value ?? 0) - (s?.historical_stock_cost_value ?? 0);
  const missing = s?.historical_stock_missing_cost ?? 0;
  const trend = a.data?.salesTrend ?? [];
  const hasSales = trend.some((p) => p.transactions > 0);
  const top = a.data?.topProducts ?? [];
  const expenses = a.data?.expenseBreakdown ?? [];
  const per = trendByMonth(range) ? "month" : "day";
  const custom = customDays(range);

  return (
    <>
      <PageHeader title="Analytics" subtitle={/branch$/i.test(b.branch.name.trim()) ? b.branch.name : `${b.branch.name} branch`} />
      <div className="ra-no-scrollbar flex gap-2 overflow-x-auto pb-1 mb-5 -mx-1 px-1" role="radiogroup" aria-label="Period">
        {rangeOptions().map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={range === o.key}
            onClick={() => setRange(o.key)}
            className={`shrink-0 h-9 px-3.5 rounded-full text-[13.5px] font-medium border transition-colors ${
              range === o.key ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "bg-ra-card border-ra-line text-ra-graphite hover:bg-ra-wash"
            }`}
          >
            {o.label}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={!!custom}
          aria-label={custom ? `Custom dates: ${rangeLabel(range)}. Change dates` : "Custom dates"}
          onClick={() => setChoosingDates(true)}
          className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13.5px] font-medium border transition-colors ${
            custom ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "bg-ra-card border-ra-line text-ra-graphite hover:bg-ra-wash"
          }`}
        >
          <Icon name="calendar" size={14} />
          <span className="ra-num">{custom ? rangeLabel(range) : "Custom"}</span>
        </button>
      </div>
      {choosingDates && (
        <CustomDatesSheet
          from={custom?.from}
          to={custom?.to}
          action="Show figures"
          onClose={() => setChoosingDates(false)}
          onApply={(from, to) => {
            setRange(customRange(from, to));
            setChoosingDates(false);
          }}
        />
      )}

      {a.error && !a.data && <LoadError message="Couldn't load analytics." onRetry={a.reload} />}
      <SavedCopyNote at={a.savedAt} />
      {!s ? (
        !a.error && <p className="text-[14px] text-ra-stone">Working out your figures…</p>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 items-start">
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-ra-graphite">Revenue</p>
            <p className="text-[40px] lg:text-[44px] leading-[1.15] font-semibold tracking-[-1.1px] ra-num">{money(revenue)}</p>
            {growth !== 0 ? (
              <p className={`text-[14px] font-medium inline-flex items-center gap-1 ${growth >= 0 ? "text-ra-green-text" : "text-ra-red-text"}`}>
                <Icon name={growth >= 0 ? "trending-up" : "trending-down"} size={15} />
                {pct(Math.abs(growth), 1)} vs previous period
              </p>
            ) : (
              <p className="text-[14px] text-ra-stone">Cash collected from sales and debt payments</p>
            )}

            <Section title="Where the money went">
              <Group>
                <Row label="Gross profit" detail={`${pct(revenue > 0 ? (s.gross_profit / revenue) * 100 : 0)} margin on goods sold`} value={money(s.gross_profit)} />
                <Row
                  label="Discounts given"
                  detail={`${pct(revenue + s.total_discounts > 0 ? (s.total_discounts / (revenue + s.total_discounts)) * 100 : 0)} of sales value`}
                  value={s.total_discounts > 0 ? `−${naira(s.total_discounts)}` : naira(0)}
                />
                <Row label="Expenses" detail={`${pct(revenue > 0 ? (s.total_expenses / revenue) * 100 : 0)} of revenue`} value={s.total_expenses > 0 ? `−${naira(s.total_expenses)}` : naira(0)} />
                <Row label={net >= 0 ? "Net profit" : "Net loss"} detail={`${pct(revenue > 0 ? (net / revenue) * 100 : 0, 1)} of revenue`} value={money(net, true)} tone={net >= 0 ? "good" : "bad"} strong />
              </Group>
            </Section>

            <div className="mt-3">
              <Group>
                <Row label="Sales" detail={`Average ${money(s.avg_transaction_value)} per sale`} value={whole(s.total_transactions)} />
                <Row label="Stock at selling price" detail={`${whole(s.historical_stock_items)} units on hand, if all sold`} value={money(s.historical_stock_value)} />
                <Row
                  label="Stock at cost price"
                  detail={
                    missing > 0
                      ? `What it cost you. ${whole(missing)} ${missing === 1 ? "product has" : "products have"} no cost price and ${missing === 1 ? "is" : "are"} left out`
                      : "What it cost you"
                  }
                  value={money(s.historical_stock_cost_value)}
                />
                {/* Only when every product has a cost price: otherwise the gap counts goods with no cost as all profit. */}
                {missing > 0 ? null : <Row label="Profit when all sold" detail="Selling price minus cost price" value={money(markup)} />}
              </Group>
            </div>

            <Section
              title="Best sellers"
              action={
                top.length > 0 ? (
                  <Link href={`/app/analytics/products?range=${range}`} className="text-[14px] font-medium text-ra-brand-text">
                    All products
                  </Link>
                ) : undefined
              }
            >
              <Group>
                {top.length === 0 ? (
                  <Empty text="Nothing sold in this period." />
                ) : (
                  top.map((p, i) => (
                    <li key={p.product_id} className="flex items-start gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
                      <span className="w-5 text-center text-[15px] font-semibold text-ra-stone">{i + 1}</span>
                      <span className="flex-1 min-w-0">
                        <span className="flex justify-between gap-3">
                          <span className="text-[15px] truncate">{p.product_name}</span>
                          <span className="text-[15px] font-semibold ra-num shrink-0">{whole(p.total_qty)} sold</span>
                        </span>
                        <span className="block h-1 rounded-full bg-ra-paper-deep mt-2 overflow-hidden">
                          <span className="block h-1 rounded-full bg-ra-brand" style={{ width: `${Math.max(4, (p.total_qty / (top[0].total_qty || 1)) * 100)}%` }} />
                        </span>
                        <span className="block text-[12.5px] text-ra-stone mt-1.5">
                          {shortMoney(p.total_revenue)} revenue · {shortMoney(p.total_profit)} profit
                        </span>
                      </span>
                    </li>
                  ))
                )}
              </Group>
            </Section>
          </div>

          <div className="min-w-0 xl:pt-[88px]">
            <Section title="Revenue and profit">
              <Card>
                {!hasSales ? (
                  <Empty text="No sales in this period." />
                ) : (
                  <>
                    <LineChart
                      label={`Revenue and profit per ${per}`}
                      showSecondary
                      data={trend.map((p) => ({ label: p.label, value: p.revenue, secondaryValue: p.profit, title: `${p.label}: ${naira(p.revenue)} revenue, ${naira(p.profit)} profit` }))}
                    />
                    <div className="flex gap-5 mt-1.5 ml-11">
                      <LegendLine color="var(--ra-ink)" label="Revenue" />
                      <LegendLine color="var(--ra-chart-1)" label="Profit" dashed />
                    </div>
                  </>
                )}
              </Card>
            </Section>

            <Section title={`Sales per ${per}`}>
              <Card>
                {!hasSales ? (
                  <Empty text="No sales in this period." />
                ) : (
                  <BarChart
                    label={`Number of sales per ${per}`}
                    format={(v) => String(Math.round(v))}
                    data={trend.map((p) => ({ label: p.label, value: p.transactions, title: `${p.label}: ${p.transactions} ${p.transactions === 1 ? "sale" : "sales"}` }))}
                  />
                )}
              </Card>
            </Section>

            <Section title="Expenses by category">
              <Card>
                {expenses.length === 0 ? (
                  <Empty text="No expenses in this period." />
                ) : (
                  <div className="flex flex-col sm:flex-row items-center gap-6 py-1">
                    <DonutChart
                      data={expenses.map((e, i) => ({ label: `${cap(e.category)}: ${naira(e.total)}`, value: e.total, color: EXPENSE_COLORS[i % EXPENSE_COLORS.length] }))}
                      centerLabel={shortMoney(s.total_expenses)}
                      centerSubLabel="total"
                    />
                    <ul className="flex-1 w-full flex flex-col gap-2">
                      {expenses.map((e, i) => (
                        <li key={e.category} className="flex items-center justify-between gap-3 text-[14px]">
                          <span className="inline-flex items-center gap-2 text-ra-graphite">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ background: EXPENSE_COLORS[i % EXPENSE_COLORS.length] }} />
                            {cap(e.category)}
                          </span>
                          <span className="font-medium ra-num">
                            {pct(e.percentage)} <span className="text-ra-stone font-normal">· {naira(e.total)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            </Section>
          </div>
        </div>
      )}
    </>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="text-[17px] font-semibold tracking-[-0.3px]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">{children}</ul>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[18px] bg-ra-card border border-ra-line px-4 py-3.5">{children}</div>;
}

function Empty({ text }: { text: string }) {
  return <p className="text-[14px] text-ra-stone text-center py-6">{text}</p>;
}

function Row({ label, detail, value, tone, strong }: { label: string; detail?: string; value: string; tone?: "good" | "bad"; strong?: boolean }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3 min-h-[58px] border-b border-ra-line-soft last:border-0">
      <span className="flex-1 min-w-0">
        <span className={`block text-[15px] ${strong ? "font-semibold" : ""}`}>{label}</span>
        {detail ? <span className="block text-[12.5px] text-ra-stone mt-0.5">{detail}</span> : null}
      </span>
      <span className={`font-semibold ra-num shrink-0 ${strong ? "text-[17px]" : "text-[15.5px]"} ${tone === "good" ? "text-ra-green-text" : tone === "bad" ? "text-ra-red-text" : ""}`}>{value}</span>
    </li>
  );
}

function LegendLine({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ra-graphite">
      <span className="w-3.5 border-t-2" style={{ borderColor: color, borderTopStyle: dashed ? "dashed" : "solid" }} />
      {label}
    </span>
  );
}
