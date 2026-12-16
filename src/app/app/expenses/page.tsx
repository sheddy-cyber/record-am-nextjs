"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { DateRangeFilter } from "@/components/app/DateRangeFilter";
import { expenseCategoryMeta, EXPENSE_PAYMENT_METHODS } from "@/components/app/expenseMeta";
import { PageHeader, Panel, TwoColumn } from "@/components/app/Page";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import { AccountTotal, DayHeader, FilterButton, IconBox, RecordGroup, RecordRow, RecordsEmpty, SearchBox, SectionNote, StatStrip, dayHeading } from "@/components/app/summary";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink } from "@/components/ra/ui";
import { naira, timeOf } from "@/lib/format";
import { fetchExpenses } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";
import { overlayExpenses, type ShownExpense } from "@/lib/data/overlay";
import { EXPENSE_CATEGORIES } from "@/lib/shared/constants";
import { isInRange, periodPhrase, resolveDateRange, type DateRangeValue, type PresetKey } from "@/lib/shared/dateRanges";

const EXPENSE_PRESETS: PresetKey[] = ["today", "this_week", "this_month", "last_month", "this_year", "all"];
const methodLabel = (m: string) => EXPENSE_PAYMENT_METHODS.find((x) => x.value === m)?.label ?? m;

/** The phone's Expenses screen: what was spent, where it went, by day. */
export default function ExpensesPage() {
  const b = useBusiness();
  const router = useRouter();
  // Owners and managers see every expense; staff see the ones they recorded.
  const ownerOrManager = b.role === "owner" || b.role === "manager";
  const ownOnly = ownerOrManager ? undefined : b.userId;
  const list = useLoader(`expenses:${b.branch.id}:${ownOnly ?? "all"}`, () => fetchExpenses(b.business.id, b.branch.id, undefined, undefined, ownOnly));

  const [range, setRange] = useState<DateRangeValue>({ preset: "this_month" });
  const resolved = resolveDateRange(range);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);
  const [category, setCategory] = useState("all");
  const [choosing, setChoosing] = useState(false);

  const all = useMemo(() => (list.data ? overlayExpenses(list.data, b.pending).filter((e) => !ownOnly || !e.recorded_by || e.recorded_by === ownOnly) : undefined), [list.data, b.pending, ownOnly]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (all ?? [])
      .filter((e) => isInRange(e.expense_date || e.created_at.slice(0, 10), resolved.from, resolved.to))
      .filter((e) => category === "all" || e.category === category)
      .filter((e) => !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || String(e.amount).includes(q));
  }, [all, resolved.from, resolved.to, category, query]);

  const total = shown.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const largest = shown.reduce((m, e) => Math.max(m, Number(e.amount) || 0), 0);
  const topCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const e of shown) totals.set(e.category, (totals.get(e.category) ?? 0) + (Number(e.amount) || 0));
    let best: string | null = null;
    for (const [cat, amt] of totals) if (!best || amt > (totals.get(best) ?? 0)) best = cat;
    return best ? expenseCategoryMeta(best).label : "—";
  }, [shown]);

  // Wide screens: what each category took, largest first.
  const byCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const e of shown) totals.set(e.category, (totals.get(e.category) ?? 0) + (Number(e.amount) || 0));
    return [...totals.entries()].map(([category, amount]) => ({ category, amount })).sort((x, y) => y.amount - x.amount);
  }, [shown]);

  const days = useMemo(() => {
    const map = new Map<string, ShownExpense[]>();
    for (const e of shown) {
      const key = e.expense_date || e.created_at.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([day, items]) => ({
        day,
        items: items.sort((x, y) => new Date(y.created_at || y.expense_date).getTime() - new Date(x.created_at || x.expense_date).getTime()),
        total: items.reduce((s, e) => s + (Number(e.amount) || 0), 0),
      }));
  }, [shown]);

  const phrase = periodPhrase(range);
  const categoryLabel = category === "all" ? "All categories" : expenseCategoryMeta(category).label;
  const filtered = Boolean(search.trim()) || category !== "all";
  const startNew = () => router.push("/app/expenses/new");

  return (
    <>
      <PageHeader
        title="Expenses"
        subtitle={ownerOrManager ? resolved.label : `${resolved.label} · yours`}
        actions={
          <ButtonLink href="/app/expenses/new" icon="plus">
            Record
          </ButtonLink>
        }
      />
      {list.error && !all && <LoadError message="Couldn't load expenses." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />

      {!all ? (
        !list.error && <p className="text-[14px] text-ra-stone">Loading expenses…</p>
      ) : (
        <TwoColumn
          asideFirst
          width={400}
          aside={
            <>
              <div className="xl:rounded-[20px] xl:bg-ra-card xl:border xl:border-ra-line xl:p-5">
                <AccountTotal
                  label={`Spent ${phrase === "yet" ? "in total" : phrase}`}
                  amount={total}
                  note={`${shown.length} ${shown.length === 1 ? "expense" : "expenses"}${ownerOrManager ? "" : " recorded by you"}${category !== "all" ? ` in ${categoryLabel}` : ""}`}
                />
                {shown.length > 0 && (
                  <StatStrip
                    className="mt-[18px]"
                    stats={[
                      { label: "Average", value: naira(Math.round(total / shown.length)) },
                      { label: "Largest", value: naira(largest) },
                      { label: "Most on", value: topCategory },
                    ]}
                  />
                )}
              </div>
              {byCategory.length > 0 && (
                <Panel title="Where it went" className="hidden xl:block">
                  <ul className="flex flex-col gap-3">
                    {byCategory.map((c) => {
                      const meta = expenseCategoryMeta(c.category);
                      return (
                        <li key={c.category}>
                          <button type="button" onClick={() => setCategory(category === c.category ? "all" : c.category)} className="w-full text-left group">
                            <span className="flex items-center gap-2.5 mb-1.5">
                              <IconBox icon={meta.icon} tint={meta.tint} size={28} glyph={14} />
                              <span className={`flex-1 text-[14px] truncate ${category === c.category ? "font-semibold" : ""} group-hover:underline underline-offset-2`}>{meta.label}</span>
                              <span className="text-[13.5px] font-semibold ra-num">{naira(c.amount)}</span>
                            </span>
                            <span className="block h-1.5 rounded-full bg-ra-paper-deep overflow-hidden">
                              <span className="block h-full rounded-full bg-ra-brand" style={{ width: `${Math.max(3, (c.amount / byCategory[0].amount) * 100)}%` }} />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              )}
            </>
          }
        >
          <div className="flex gap-2.5 mb-3">
            <SearchBox value={search} onChange={setSearch} placeholder="Search note, category or amount" />
            <FilterButton active={category !== "all"} onClick={() => setChoosing(true)} label={`Category: ${categoryLabel}`} />
          </div>
          <DateRangeFilter value={range} onChange={setRange} presets={EXPENSE_PRESETS} className="mb-[18px]" />

          {days.length === 0 ? (
            <RecordsEmpty
              icon="dollar-sign"
              title={all.length === 0 ? (ownerOrManager ? "No expenses yet" : "No expenses recorded by you") : `No expenses ${phrase}`}
              text={
                all.length === 0
                  ? "Record costs like rent, electricity, transport and salaries to see where the money goes."
                  : filtered
                    ? "Nothing matches your search or category."
                    : "Try a different date range, or record one."
              }
              action={
                all.length === 0 || !filtered ? (
                  <Button size="sm" variant="secondary" icon="plus" onClick={startNew}>
                    Record expense
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setCategory("all");
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          ) : (
            <>
              {days.map((d) => (
                <section key={d.day} className="mb-[18px]">
                  <DayHeader label={dayHeading(d.day)} total={naira(d.total)} />
                  <RecordGroup>
                    {d.items.map((e) => {
                      const meta = expenseCategoryMeta(e.category);
                      return (
                        <RecordRow
                          key={e.id}
                          icon={meta.icon}
                          tint={meta.tint}
                          title={e.description || meta.label}
                          detail={[meta.label, methodLabel(e.payment_method), e.created_at ? timeOf(e.created_at) : null].filter(Boolean).join(" · ")}
                          amount={naira(e.amount)}
                          status={e.pending ? { label: "Not synced", tone: "warning" } : null}
                          onClick={() => router.push(`/app/expenses/new?id=${encodeURIComponent(e.id)}`)}
                        />
                      );
                    })}
                  </RecordGroup>
                </section>
              ))}
              <SectionNote className="text-center">Tap an expense to edit or delete it.</SectionNote>
            </>
          )}
        </TwoColumn>
      )}

      {choosing && (
        <Sheet title="Category" onClose={() => setChoosing(false)}>
          <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Show expenses of one kind</p>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden">
            {[{ value: "all", label: "All categories" }, ...EXPENSE_CATEGORIES].map((c) => {
              const meta = c.value === "all" ? null : expenseCategoryMeta(c.value);
              const active = category === c.value;
              return (
                <li key={c.value} className="border-b border-ra-line-soft last:border-0">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(c.value);
                      setChoosing(false);
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-ra-wash"
                  >
                    <IconBox icon={meta ? meta.icon : "layers"} tint={meta ? meta.tint : "neutral"} size={34} glyph={16} />
                    <span className="flex-1 text-[15px]">{meta ? meta.label : "All categories"}</span>
                    {active && <Icon name="check" size={18} className="text-ra-brand-text" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </>
  );
}
