"use client";

import { useEffect, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { MoneyInput } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { EmptyRow, ListCard, LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Badge, Button, Field, Notice, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira, parseAmount, timeOf } from "@/lib/format";
import { fetchDayBalance } from "@/lib/data/balance";
import { localDateString } from "@/lib/data/queries";
import { buildDayClose, buildDayReopen, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { PAYMENT_METHOD_LABEL } from "@/lib/shared/constants";
import type { BalanceEntry } from "@/lib/shared/dailyBalance";
import type { DailySummary } from "@/lib/shared/types";

const parseDay = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};
const shift = (d: string, by: number) => {
  const x = parseDay(d);
  x.setDate(x.getDate() + by);
  return localDateString(x);
};
const round = (n: number) => Number(n.toFixed(2));

/** "Cash", or "Mixed (₦2,000 cash · ₦3,000 transfer · GTBank)", as the phone's entry lines. */
function methodLine(e: BalanceEntry) {
  if (e.payment_method === "mixed" && e.cash_amount != null)
    return `Mixed (${naira(e.cash_amount)} cash · ${naira(e.transfer_amount ?? 0)} transfer${e.bank_name ? ` · ${e.bank_name}` : ""})`;
  const label = PAYMENT_METHOD_LABEL[e.payment_method] ?? e.payment_method;
  return e.bank_name ? `${label} · ${e.bank_name}` : label;
}

/** The phone's Daily Balance screen: a day's money in and out, expected cash, and closing the day. */
export default function DailyBalancePage() {
  const b = useBusiness();
  const today = localDateString();
  const [date, setDate] = useState(today);
  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("date");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today) setDate(d);
  }, [today]);

  const snap = useLoader(`balance:${b.branch.id}:${date}:${b.includeCosts}`, () => fetchDayBalance(b.business.id, b.branch.id, date, b.includeCosts, b.products));
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  // From the "close your books" reminder: open the close sheet once the day has loaded.
  const [wantClose, setWantClose] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (new URLSearchParams(window.location.search).get("close") === "1") setWantClose(true);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A close or reopen still waiting on this device shows straight away.
  const waitingDay = useMemo(() => b.pending.filter((i) => i.meta?.day?.date === date && i.meta.day.branchId === b.branch.id).at(-1)?.meta?.day, [b.pending, b.branch.id, date]);
  const otherWaiting = b.pending.filter((i) => !i.meta?.day).length;

  const data = snap.data;
  const summary: DailySummary | undefined = data
    ? waitingDay?.summary
      ? { ...data.summary, ...waitingDay.summary, cash_in_hand_expected: data.summary.cash_in_hand_expected }
      : waitingDay?.reopened
        ? { ...data.summary, is_closed: false }
        : data.summary
    : undefined;
  const entries = data?.entries ?? [];
  const sales = entries.filter((e) => e.type === "sale");
  const repayments = entries.filter((e) => e.type === "debt_repayment");
  const expenses = entries.filter((e) => e.type === "expense");
  const repaid = repayments.reduce((s, e) => s + e.amount, 0);
  const revenue = (summary?.total_sales ?? 0) + repaid;
  const entryDiscounts = sales.reduce((s, e) => s + Number(e.discount_amount ?? 0), 0);
  const discounts = Math.max(summary?.total_discounts ?? 0, entryDiscounts);
  const discounted = sales.filter((e) => Number(e.discount_amount ?? 0) > 0).length;
  const isClosed = Boolean(summary?.is_closed);
  const isToday = date === today;
  const dayLabel = isToday ? "Today" : date === shift(today, -1) ? "Yesterday" : new Intl.DateTimeFormat("en-NG", { weekday: "long" }).format(parseDay(date));
  const dayFull = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "long", year: "numeric" }).format(parseDay(date));
  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };
  useEffect(() => {
    if (!wantClose || !data) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setWantClose(false);
    if (!isClosed) setClosing(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [wantClose, data, isClosed]);

  const reopen = async () => {
    setBusy(true);
    setError(null);
    try {
      await submitBatch(buildDayReopen(b.business.id, b.branch.id, date), ctx);
      setReopening(false);
      void snap.reload();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The day couldn't be reopened. Try again."));
      setReopening(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Daily balance"
        subtitle={b.includeCosts ? "Cash reconciliation, profit and day close" : "End of day register and sales reconciliation"}
        actions={isClosed ? <Badge tone="success">Closed</Badge> : undefined}
      />

      {/* Day picker, as the phone's swipeable date header */}
      <div className="flex items-center gap-2 mb-5 max-w-[560px] rounded-[18px] bg-ra-card border border-ra-line p-2">
        <button type="button" aria-label="Previous day" onClick={() => setDate(shift(date, -1))} className="w-11 h-11 rounded-[12px] inline-flex items-center justify-center hover:bg-ra-wash">
          <Icon name="chevron-left" size={20} />
        </button>
        <label className="flex-1 text-center cursor-pointer relative">
          <span className="block text-[16px] font-semibold">{dayLabel}</span>
          <span className="block text-[13px] text-ra-stone">{dayFull}</span>
          <input
            type="date"
            aria-label="Jump to date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
        </label>
        <button type="button" aria-label="Next day" disabled={isToday} onClick={() => setDate(shift(date, 1))} className="w-11 h-11 rounded-[12px] inline-flex items-center justify-center hover:bg-ra-wash disabled:opacity-30 disabled:hover:bg-transparent">
          <Icon name="chevron-right" size={20} />
        </button>
      </div>

      {snap.error && !data && <LoadError message="Couldn't load this day's balance." onRetry={snap.reload} />}
      <SavedCopyNote at={snap.savedAt} />
      {otherWaiting > 0 && isToday && (
        <div className="mb-4 max-w-[720px]">
          <Notice tone="warning">
            {otherWaiting} {otherWaiting === 1 ? "record is" : "records are"} saved on this device and not synced yet, so {otherWaiting === 1 ? "it isn't" : "they aren't"} counted here. Sync before closing so the figures are complete.
          </Notice>
        </div>
      )}
      {error && (
        <div className="mb-4 max-w-[720px]">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      {!data || !summary ? (
        !snap.error && <p className="text-[14px] text-ra-stone">Loading the day…</p>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6 items-start">
          <div className="flex flex-col gap-5 min-w-0">
            <div className={`grid gap-2.5 ${b.includeCosts ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2"}`}>
              <Metric label="Total revenue" value={naira(revenue)} note={`${sales.length + repayments.length} revenue ${sales.length + repayments.length === 1 ? "entry" : "entries"}`} tone="good" />
              {b.includeCosts && <Metric label="Total expenses" value={naira(summary.total_expenses)} note={`${expenses.length} ${expenses.length === 1 ? "item" : "items"}`} tone="bad" />}
              {b.includeCosts && <Metric label="Net profit" value={naira(summary.net_profit)} note="after capital and expenses" tone={summary.net_profit >= 0 ? "good" : "bad"} />}
              <Metric label="Expected cash" value={naira(summary.cash_in_hand_expected)} note="cash on hand" />
            </div>

            {discounts > 0 && (
              <div className="rounded-[18px] bg-ra-card border border-ra-line px-4 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] text-ra-stone">Total discounts given</p>
                  <p className="text-[18px] font-semibold ra-num">{naira(discounts)}</p>
                </div>
                <Badge tone="neutral">
                  {discounted} discounted {discounted === 1 ? "sale" : "sales"}
                </Badge>
              </div>
            )}

            {b.includeCosts && isClosed && summary.cash_in_hand_actual != null && <Reconciliation s={summary} />}

            {data.digitalInflows.totalDigital > 0 && (
              <section className="rounded-[18px] bg-ra-card border border-ra-line p-4">
                <div className="flex items-baseline justify-between mb-3">
                  <h2 className="text-[16px] font-semibold">Digital and bank inflows</h2>
                  <span className="text-[16px] font-semibold ra-num">{naira(data.digitalInflows.totalDigital)}</span>
                </div>
                {data.digitalInflows.byBank.length > 0 && <Inflows title={`Bank transfers (${naira(data.digitalInflows.totalTransfer)})`} items={data.digitalInflows.byBank} />}
                {data.digitalInflows.byPos.length > 0 && <Inflows title={`POS and card payments (${naira(data.digitalInflows.totalPos)})`} items={data.digitalInflows.byPos} />}
              </section>
            )}

            {sales.length > 0 && <Entries title={`Sales (${sales.length})`} items={sales} />}
            {repayments.length > 0 && <Entries title={`Debt payments received (${repayments.length})`} items={repayments} />}
            {b.includeCosts && expenses.length > 0 && <Entries title={`Expenses (${expenses.length})`} items={expenses} />}
            {(b.includeCosts ? entries.length === 0 : sales.length + repayments.length === 0) && (
              <div className="rounded-[18px] bg-ra-card border border-ra-line">
                <EmptyRow text={b.includeCosts ? "No sales, expenses or debt payments were recorded for this day." : "No sales or debt payments were recorded for this day."} />
              </div>
            )}
          </div>

          <aside className="xl:sticky xl:top-6 flex flex-col gap-3">
            {isClosed && summary.notes ? (
              <div className="rounded-[18px] bg-ra-paper-deep p-4">
                <p className="text-[13px] font-medium text-ra-stone mb-1">Closing note</p>
                <p className="text-[15px] text-ra-graphite italic">&ldquo;{summary.notes}&rdquo;</p>
              </div>
            ) : null}
            {!isClosed ? (
              <Button size="lg" full icon="check-circle" onClick={() => setClosing(true)}>
                {isToday ? "Close and balance today" : "Close and balance day"}
              </Button>
            ) : (
              <Notice tone="success">This day is balanced and closed.{waitingDay ? " It will sync when you're back online." : ""}</Notice>
            )}
            {b.includeCosts && isClosed && (
              <Button size="lg" full variant="secondary" icon="rotate-ccw" onClick={() => setReopening(true)}>
                Reopen balance
              </Button>
            )}
          </aside>
        </div>
      )}

      {closing && summary && (
        <CloseDaySheet
          summary={summary}
          revenue={revenue}
          discounts={discounts}
          showProfit={b.includeCosts}
          dateLabel={`${dayLabel === "Today" || dayLabel === "Yesterday" ? `${dayLabel}, ` : ""}${dayFull}`}
          onClose={() => setClosing(false)}
          onSave={async (actualCash, notes) => {
            await submitBatch(buildDayClose({ summary, actualCash, notes, userId: b.userId }), ctx);
            setClosing(false);
            void snap.reload();
          }}
        />
      )}

      {reopening && (
        <Sheet title="Reopen this day?" onClose={() => setReopening(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {`The balance for ${dayFull} will be opened again so it can be counted and closed again.`}
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setReopening(false)}>
              Keep closed
            </Button>
            <Button full loading={busy} onClick={reopen}>
              Reopen
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Metric({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-[18px] bg-ra-card border border-ra-line px-4 py-3.5 min-w-0">
      <p className="text-[13px] text-ra-stone">{label}</p>
      <p className={`text-[20px] font-semibold tracking-[-0.4px] ra-num truncate ${tone === "good" ? "text-ra-green-text" : tone === "bad" ? "text-ra-red-text" : ""}`}>{value}</p>
      <p className="text-[12px] text-ra-stone">{note}</p>
    </div>
  );
}

function Reconciliation({ s }: { s: DailySummary }) {
  const diff = round(Number(s.cash_in_hand_actual ?? 0) - Number(s.cash_in_hand_expected));
  const tone = diff === 0 ? "success" : diff > 0 ? "info" : "danger";
  return (
    <Notice tone={tone} icon={diff === 0 ? "check-circle" : diff > 0 ? "trending-up" : "alert-triangle"}>
      <span className="block font-semibold mb-1">Cash reconciliation</span>
      <span className="grid grid-cols-3 gap-2 ra-num">
        <span>
          <span className="block text-[12px] opacity-80">Expected</span>
          {naira(s.cash_in_hand_expected)}
        </span>
        <span>
          <span className="block text-[12px] opacity-80">Actual</span>
          {naira(s.cash_in_hand_actual)}
        </span>
        <span>
          <span className="block text-[12px] opacity-80">Difference</span>
          {diff > 0 ? "+" : ""}
          {naira(diff)}
        </span>
      </span>
    </Notice>
  );
}

function Inflows({ title, items }: { title: string; items: { bankName: string; total: number; count: number }[] }) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="text-[12.5px] font-medium text-ra-stone mb-1">{title}</p>
      <ul className="divide-y divide-ra-line-soft">
        {items.map((i) => (
          <li key={i.bankName} className="flex items-center justify-between py-2 text-[14.5px]">
            <span>
              {i.bankName} <span className="text-ra-stone text-[13px]">({i.count} {i.count === 1 ? "payment" : "payments"})</span>
            </span>
            <span className="font-semibold ra-num">{naira(i.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Entries({ title, items }: { title: string; items: BalanceEntry[] }) {
  return (
    <ListCard title={title}>
      {items.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-4 py-3 border-b border-ra-line-soft last:border-0">
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2">
              <span className="text-[15px] font-medium truncate">{e.description}</span>
              {Number(e.discount_amount ?? 0) > 0 && <Badge tone="warning">-{naira(e.discount_amount)} off</Badge>}
            </span>
            <span className="block text-[13px] text-ra-stone truncate">
              {timeOf(e.time)} · {methodLine(e)}
            </span>
          </span>
          <span className={`text-[15px] font-semibold ra-num ${e.amount < 0 ? "text-ra-red-text" : "text-ra-green-text"}`}>
            {e.amount < 0 ? `-${naira(Math.abs(e.amount))}` : `+${naira(e.amount)}`}
          </span>
        </li>
      ))}
    </ListCard>
  );
}

/** The phone's close-day screen: the day's figures, the cash counted, and the difference. */
function CloseDaySheet({
  summary,
  revenue,
  discounts,
  showProfit,
  dateLabel,
  onClose,
  onSave,
}: {
  summary: DailySummary;
  revenue: number;
  discounts: number;
  showProfit: boolean;
  dateLabel: string;
  onClose: () => void;
  onSave: (actualCash: number, notes: string) => Promise<void>;
}) {
  const expected = Number(summary.cash_in_hand_expected ?? 0);
  const [cash, setCash] = useState((summary.cash_in_hand_actual ?? expected).toFixed(0));
  const [notes, setNotes] = useState(summary.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counted = cash.trim() === "" ? NaN : parseAmount(cash);
  const diff = Number.isNaN(counted) ? null : round(counted - expected);

  const rows: { label: string; value: string; cls?: string }[] = [
    { label: "Total revenue", value: naira(revenue), cls: "text-ra-green-text" },
    ...(discounts > 0 ? [{ label: "Total discounts given", value: naira(discounts) }] : []),
    ...(showProfit
      ? [
          { label: "Total expenses", value: naira(summary.total_expenses), cls: "text-ra-red-text" },
          { label: "Net profit", value: naira(summary.net_profit), cls: summary.net_profit >= 0 ? "text-ra-green-text" : "text-ra-red-text" },
        ]
      : []),
    { label: "Expected cash in hand", value: naira(expected) },
  ];

  const save = async () => {
    if (Number.isNaN(counted) || counted < 0) return setError("Enter the cash you counted.");
    setBusy(true);
    setError(null);
    try {
      await onSave(counted, notes);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The day couldn't be closed. Try again."));
      setBusy(false);
    }
  };

  return (
    <Sheet title="Close and balance day" onClose={onClose}>
      <p className="text-[14px] text-ra-stone -mt-2 mb-4">{dateLabel}</p>
      <dl className="rounded-[14px] bg-ra-paper-deep px-4 py-1 mb-4">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between py-2.5 border-b border-ra-line-soft last:border-0">
            <dt className="text-[14px] text-ra-graphite">{r.label}</dt>
            <dd className={`text-[15px] font-semibold ra-num ${r.cls ?? ""}`}>{r.value}</dd>
          </div>
        ))}
      </dl>
      <Field id="counted" label="Actual cash counted" hint="Count the cash in your drawer or register and enter the amount.">
        <MoneyInput id="counted" value={cash} onChange={setCash} autoFocus />
      </Field>
      {diff !== null && (
        <div className="mb-4">
          <Notice tone={diff === 0 ? "success" : diff > 0 ? "info" : "danger"} icon={diff === 0 ? "check-circle" : diff > 0 ? "trending-up" : "alert-triangle"}>
            {diff === 0
              ? "Balance is exact. No cash difference."
              : diff > 0
                ? `Surplus: ${naira(diff)} extra cash in the register.`
                : `Shortage: ${naira(-diff)} missing from the register.`}
          </Notice>
        </div>
      )}
      <Field id="close-notes" label="Notes (optional)">
        <textarea id="close-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} placeholder="Any notes, or the reason for a difference" className={`${inputClass} py-3 min-h-[76px]`} />
      </Field>
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <Button size="lg" full loading={busy} onClick={save}>
        Confirm and close day
      </Button>
    </Sheet>
  );
}
