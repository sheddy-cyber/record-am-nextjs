"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { ReceiptSheet } from "@/components/app/Receipt";
import { receiptBusiness } from "@/components/app/SaleActions";
import Sheet from "@/components/app/Sheet";
import { ActivityRow, LoadError, SavedCopyNote } from "@/components/app/records";
import { Pill, PillRow } from "@/components/app/DateRangeFilter";
import { RecordsEmpty, SearchBox } from "@/components/app/summary";
import { outboxCounts } from "@/components/app/SyncStatus";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Notice, Spinner, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { fetchActivities, localDateString } from "@/lib/data/queries";
import { syncOutbox, useOutbox } from "@/lib/data/outbox";
import { loadMergedReceipt, type ReceiptView } from "@/lib/data/receipts";
import { buildSaleDelete, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { overlayActivities, type ShownActivity } from "@/lib/data/overlay";

const PAGE_SIZE = 50;
type DateFilter = "all" | "today" | "week" | "month" | "custom";

/** The phone's Sales filters: all history, today, this week (from Monday), this month, or one day. */
function rangeDates(filter: DateFilter, day: string): { from?: Date; to?: Date } {
  const now = new Date();
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  if (filter === "today") return { from: start(now), to: end };
  if (filter === "week") return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)), to: end };
  if (filter === "month") return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: end };
  if (filter === "custom") {
    const [y, m, d] = day.split("-").map(Number);
    return { from: new Date(y, m - 1, d), to: new Date(y, m - 1, d, 23, 59, 59, 999) };
  }
  return {};
}

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayLabel = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
  const t = new Date();
  const yd = new Date();
  yd.setDate(t.getDate() - 1);
  if (date.toDateString() === t.toDateString()) return `Today · ${long}`;
  if (date.toDateString() === yd.toDateString()) return `Yesterday · ${long}`;
  return `${new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(date)}, ${long}`;
};

/** Sales that can be chosen: synced sales (debt payments and unsent records can't). */
const choosable = (a: ShownActivity) => a.kind === "sale" && !a.pending;

export default function SalesPage() {
  const b = useBusiness();
  const [filter, setFilter] = useState<DateFilter>("all");
  const [day, setDay] = useState(() => localDateString());
  const [picking, setPicking] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pages, setPages] = useState(1);
  const pagesRef = useRef(pages);
  useEffect(() => {
    pagesRef.current = pages;
  });
  const rangeKey = filter === "custom" ? `day-${day}` : filter;
  const list = useLoader(`activity:${b.branch.id}:${rangeKey}:${b.includeCosts}`, () => {
    const { from, to } = rangeDates(filter, day);
    return fetchActivities(b.business.id, b.branch.id, { from, to, limit: PAGE_SIZE * pagesRef.current, includeCosts: b.includeCosts });
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const hasMore = (list.data?.length ?? 0) >= PAGE_SIZE * pages;
  const loadMore = async () => {
    pagesRef.current = pages + 1;
    setPages(pages + 1);
    setLoadingMore(true);
    await list.reload();
    setLoadingMore(false);
  };
  const shown = useMemo(() => {
    if (!list.data) return undefined;
    const { from, to } = rangeDates(filter, day);
    return overlayActivities(list.data, b.pending, from, to);
  }, [list.data, b.pending, filter, day]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !shown) return shown;
    return shown.filter(
      (a) =>
        a.customer_name?.toLowerCase().includes(q) ||
        a.reference?.toLowerCase().includes(q) ||
        a.sold_by_name?.toLowerCase().includes(q) ||
        a.notes?.toLowerCase().includes(q) ||
        a.items?.some((i) => i.product_name?.toLowerCase().includes(q)),
    );
  }, [shown, search]);
  const groups = useMemo(() => {
    const map = new Map<string, ShownActivity[]>();
    for (const a of filtered ?? []) map.set(dayKey(a.created_at), [...(map.get(dayKey(a.created_at)) ?? []), a]);
    return [...map.entries()]
      .sort((x, y) => y[0].localeCompare(x[0]))
      .map(([key, items]) => ({
        key,
        label: dayLabel(key),
        // Money actually collected that day (as Home counts it).
        total: items.reduce((s, a) => s + (Number(a.amount_paid) || 0), 0),
        items: items.sort((x, y) => new Date(y.created_at).getTime() - new Date(x.created_at).getTime()),
      }));
  }, [filtered]);
  const totals = useMemo(() => {
    const rows = filtered ?? [];
    return {
      received: rows.reduce((s, a) => s + Number(a.amount_paid ?? 0), 0),
      owed: rows.filter((a) => a.kind === "sale").reduce((s, a) => s + Number(a.amount_owed ?? 0), 0),
      sales: rows.filter((a) => a.kind === "sale").length,
    };
  }, [filtered]);
  const outbox = useOutbox();
  const { waiting, failed } = outboxCounts(outbox.items);

  // Opened from Home: open that record.
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpenId(new URLSearchParams(window.location.search).get("open"));
  }, []);
  useEffect(() => {
    if (!openId || !shown) return;
    const [kind, id] = openId.split(":");
    document.getElementById(`activity-${kind}-${id}`)?.scrollIntoView({ block: "center" });
  }, [openId, shown]);

  // Choosing sales to combine into one receipt or delete together (the phone's selection).
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const chosen = useMemo(() => (shown ?? []).filter((a) => choosable(a) && picked.has(a.id)), [shown, picked]);
  const chosenTotal = chosen.reduce((s, a) => s + Number(a.total_amount ?? 0), 0);
  const [merging, setMerging] = useState(false);
  const [merged, setMerged] = useState<{ view: ReceiptView; fromDevice: boolean } | null>(null);
  // The sales being deleted, as they were when Delete was pressed (the list
  // shrinks as each one goes).
  const [deleting, setDeleting] = useState<null | {
    queue: ShownActivity[];
    amount: number;
    done: number;
    running: boolean;
    error: string | null;
  }>(null);
  const [error, setError] = useState<string | null>(null);

  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
    setError(null);
  };
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allChoosable = (shown ?? []).filter(choosable);
  const everyPicked = allChoosable.length > 0 && allChoosable.every((a) => picked.has(a.id));

  async function combine() {
    if (chosen.length < 2) return;
    setMerging(true);
    setError(null);
    try {
      setMerged(await loadMergedReceipt(chosen, b.includeCosts));
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The combined receipt couldn't be prepared right now."));
    } finally {
      setMerging(false);
    }
  }

  const askDelete = () => setDeleting({ queue: chosen, amount: chosenTotal, done: 0, running: false, error: null });

  async function deleteChosen() {
    if (!deleting) return;
    const { queue, amount } = deleting;
    // After a refusal part-way, carry on with the ones not yet deleted.
    let done = deleting.done;
    setDeleting({ queue, amount, done, running: true, error: null });
    for (const a of queue.slice(done)) {
      try {
        await submitBatch(buildSaleDelete(a, b.branch.id, b.products), { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
        done += 1;
        setDeleting({ queue, amount, done, running: true, error: null });
        setPicked((prev) => {
          const next = new Set(prev);
          next.delete(a.id);
          return next;
        });
      } catch (err) {
        const why = dbMessage(err as { message?: string }, "It couldn't be deleted.");
        setDeleting({
          queue,
          amount,
          done,
          running: false,
          error: done > 0 ? `${done} of ${queue.length} deleted. Sale ${a.reference} wasn't: ${why}` : `Nothing was deleted. ${why}`,
        });
        void b.reloadProducts();
        return;
      }
    }
    void b.reloadProducts();
    setDeleting(null);
    stopSelecting();
  }

  return (
    <>
      <PageHeader
        title="Sales"
        subtitle={filtered ? `${filtered.length}${hasMore ? "+" : ""} ${filtered.length === 1 ? "record" : "records"} · ${b.branch.name}` : b.branch.name}
        actions={
          <>
            <Button variant="secondary" icon={selecting ? "x" : "check-circle"} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
              {selecting ? "Done" : "Select"}
            </Button>
            <ButtonLink href="/app/sales/new" icon="plus">
              New sale
            </ButtonLink>
          </>
        }
      />
      {waiting + failed > 0 && (
        <button
          type="button"
          onClick={() => void syncOutbox(b.userId)}
          className={`w-full mb-3 flex items-center gap-2 px-3.5 py-2.5 rounded-[12px] text-left ${failed > 0 ? "bg-ra-red-tint text-ra-red-text" : "bg-ra-amber-tint text-ra-amber-text"}`}
        >
          <Icon name={outbox.syncing ? "refresh-cw" : "upload-cloud"} size={14} />
          <span className="flex-1 text-[13px] font-medium">
            {outbox.syncing ? "Syncing sales to cloud..." : `${waiting + failed} record${waiting + failed === 1 ? "" : "s"} not synced yet`}
          </span>
          <span className="text-[13px] font-semibold">{failed > 0 ? "Retry" : "Sync Now"}</span>
        </button>
      )}
      <div className="flex flex-col gap-2.5 mb-5 xl:flex-row xl:items-center xl:gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Search receipt #, customer, item, staff..." className="sm:max-w-[520px] xl:max-w-[420px]" />
        <PillRow label="Period">
          {(
            [
              { id: "all", label: "All History" },
              { id: "today", label: "Today" },
              { id: "week", label: "This Week" },
              { id: "month", label: "This Month" },
            ] as const
          ).map((c) => (
            <Pill
              key={c.id}
              label={c.label}
              active={filter === c.id}
              onClick={() => {
                setFilter(c.id);
                setPages(1);
                pagesRef.current = 1;
                setPicked(new Set());
              }}
            />
          ))}
          <Pill
            label={filter === "custom" ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${day}T00:00`)) : "Pick Date"}
            icon="calendar"
            active={filter === "custom"}
            onClick={() => setPicking(day)}
          />
        </PillRow>
      </div>
      {list.error && <LoadError message="Couldn't load sales." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />
      <div className="grid grid-cols-3 gap-2.5 mb-5">
        <Figure label="Received" value={filtered ? naira(totals.received) : null} />
        <Figure label="Sales" value={filtered ? String(totals.sales) : null} />
        <Figure label="Owed" value={filtered ? naira(totals.owed) : null} red={totals.owed > 0} />
      </div>
      {selecting && (
        <p className="text-[14px] text-ra-graphite mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          Choose sales to combine into one receipt or delete together.
          {allChoosable.length > 0 && (
            <button type="button" onClick={() => setPicked(everyPicked ? new Set() : new Set(allChoosable.map((a) => a.id)))} className="font-medium text-ra-brand-text hover:opacity-70">
              {everyPicked ? "Clear all" : "Choose all"}
            </button>
          )}
        </p>
      )}
      {!filtered ? (
        !list.error && <div className="rounded-[18px] bg-ra-card border border-ra-line h-[240px] animate-pulse" />
      ) : groups.length === 0 ? (
        <RecordsEmpty
          icon="shopping-cart"
          title={filter !== "all" || search ? "No matching sales found" : "No sales yet"}
          text={filter !== "all" || search ? 'Try clearing your search or selecting "All History" to view every sale.' : "Record your first sale, import from Excel, or record a debt collection."}
          action={
            filter !== "all" || search ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFilter("all");
                  setSearch("");
                }}
              >
                Show All History
              </Button>
            ) : (
              <ButtonLink href="/app/sales/new" size="sm" variant="secondary">
                Record Sale
              </ButtonLink>
            )
          }
        />
      ) : (
        <>
          {/* Headings for the columns the rows add when the list is wide (same container widths). */}
          <div className="@container">
            <div className="hidden @[720px]:flex items-center gap-3 px-4 pb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.6px] text-ra-stone">
              <span className="w-[38px] shrink-0" />
              <span className="flex-1">Customer and items</span>
              <span className="w-[170px] shrink-0">Payment</span>
              <span className="hidden @[900px]:block w-[140px] shrink-0">Recorded by</span>
              <span className="w-[150px] shrink-0 text-right">Amount</span>
            </div>
          </div>
          {groups.map((g) => (
            <section key={g.key} className="mb-3.5">
              <div className="sticky top-0 z-10 bg-ra-paper/95 backdrop-blur flex items-center justify-between gap-3 px-1 py-2">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ra-graphite">
                  <Icon name="calendar" size={12} className="text-ra-stone" />
                  {g.label}
                </span>
                <span className="rounded-full bg-ra-green-tint text-ra-green-text px-2.5 py-0.5 text-[12.5px] font-semibold ra-num">+{naira(g.total)}</span>
              </div>
              <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                {g.items.map((a) => (
                  <ActivityRow
                    key={`${a.kind}-${a.id}`}
                    a={a}
                    defaultOpen={openId === `${a.kind}:${a.id}`}
                    select={selecting ? { selected: picked.has(a.id), disabled: !choosable(a), onToggle: () => toggle(a.id) } : undefined}
                  />
                ))}
              </ul>
            </section>
          ))}
          <div className="flex flex-col items-center gap-2.5 pt-2 pb-4 text-[12.5px] text-ra-stone">
            {loadingMore ? (
              <span className="flex items-center gap-2">
                <Spinner size={15} /> Loading {PAGE_SIZE} more…
              </span>
            ) : hasMore ? (
              <>
                <span>Showing the latest {shown?.length ?? 0} records</span>
                <Button size="sm" variant="secondary" icon="chevron-down" onClick={loadMore}>
                  Load {PAGE_SIZE} more
                </Button>
              </>
            ) : (
              <span>Showing all {shown?.length ?? 0} matching records</span>
            )}
          </div>
        </>
      )}

      {picking !== null && (
        <Sheet title="Filter sales by date" onClose={() => setPicking(null)}>
          <input type="date" value={picking} max={localDateString()} onChange={(e) => e.target.value && setPicking(e.target.value)} className={`${inputClass} ra-num mb-5`} aria-label="Date" />
          <Button
            full
            onClick={() => {
              const today = localDateString();
              setDay(picking > today ? today : picking);
              setFilter("custom");
              setPages(1);
              pagesRef.current = 1;
              setPicked(new Set());
              setPicking(null);
            }}
          >
            Show this date
          </Button>
        </Sheet>
      )}

      {selecting && (
        <div className="sticky bottom-[max(16px,env(safe-area-inset-bottom))] mt-4 z-20">
          <div className="rounded-[20px] bg-ra-ink text-ra-on-ink px-4 py-3 flex flex-wrap items-center gap-3 shadow-[0_8px_24px_rgba(0,18,25,0.25)]">
            <span className="w-8 h-8 rounded-full bg-ra-on-ink/15 inline-flex items-center justify-center text-[14px] font-semibold ra-num">{chosen.length}</span>
            <span className="flex-1 min-w-[120px]">
              <span className="block text-[15px] font-semibold">{chosen.length === 1 ? "1 sale chosen" : `${chosen.length} sales chosen`}</span>
              <span className="block text-[13px] opacity-75 ra-num">{naira(chosenTotal)}</span>
            </span>
            <button
              type="button"
              disabled={chosen.length === 0}
              onClick={askDelete}
              aria-label="Delete chosen sales"
              className="h-10 px-3.5 rounded-[12px] bg-ra-red-tint text-ra-red-text inline-flex items-center gap-1.5 text-[14px] font-semibold disabled:opacity-40"
            >
              <Icon name="trash" size={16} /> Delete
            </button>
            <button
              type="button"
              disabled={chosen.length < 2 || merging}
              onClick={combine}
              className="h-10 px-4 rounded-[12px] bg-ra-brand text-white inline-flex items-center gap-1.5 text-[14px] font-semibold disabled:opacity-50"
            >
              <Icon name="file-text" size={16} />
              {merging ? "Preparing…" : chosen.length < 2 ? "Choose 2+ to combine" : `Combine receipt (${chosen.length})`}
            </button>
          </div>
          {error && (
            <div className="mt-2">
              <Notice tone="danger">{error}</Notice>
            </div>
          )}
        </div>
      )}

      {merged && <ReceiptSheet view={merged.view} fromDevice={merged.fromDevice} business={receiptBusiness(b)} onClose={() => setMerged(null)} />}

      {deleting && (
        <Sheet title={deleting.queue.length === 1 ? "Delete this sale?" : `Delete ${deleting.queue.length} sales?`} onClose={() => !deleting.running && setDeleting(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {deleting.queue.length === 1 ? `Sale ${deleting.queue[0].reference}` : `These ${deleting.queue.length} sales`} ({naira(deleting.amount)}) will be removed. Their items go
            back into stock, and their debts and any payments on those debts are removed too. This can&apos;t be undone.
          </p>
          {deleting.error && (
            <div className="mb-4">
              <Notice tone="danger">{deleting.error}</Notice>
            </div>
          )}
          <div className="flex gap-2.5">
            <Button variant="secondary" full disabled={deleting.running} onClick={() => setDeleting(null)}>
              Keep them
            </Button>
            <Button variant="danger" full loading={deleting.running} onClick={deleteChosen}>
              {deleting.running ? `Deleting ${Math.min(deleting.done + 1, deleting.queue.length)} of ${deleting.queue.length}` : deleting.done > 0 ? "Delete the rest" : "Delete"}
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Figure({ label, value, red }: { label: string; value: string | null; red?: boolean }) {
  return (
    <div className="rounded-[18px] bg-ra-paper-deep p-3.5">
      <p className="text-[12.5px] font-medium text-ra-stone">{label}</p>
      {value === null ? (
        <span className="block mt-1 w-16 h-5 rounded bg-ra-line animate-pulse" />
      ) : (
        <p className={`text-[18px] font-semibold tracking-[-0.3px] ra-num mt-0.5 ${red ? "text-ra-red-text" : ""}`}>{value}</p>
      )}
    </div>
  );
}
