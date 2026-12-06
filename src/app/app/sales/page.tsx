"use client";

import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { ReceiptSheet } from "@/components/app/Receipt";
import { receiptBusiness } from "@/components/app/SaleActions";
import Sheet from "@/components/app/Sheet";
import { ActivityRow, EmptyRow, ListCard, LoadError, SavedCopyNote } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { fetchActivities } from "@/lib/data/queries";
import { loadMergedReceipt, type ReceiptView } from "@/lib/data/receipts";
import { buildSaleDelete, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { overlayActivities, type ShownActivity } from "@/lib/data/overlay";

const RANGES = [
  { key: "today", label: "Today", days: 0 },
  { key: "yesterday", label: "Yesterday", days: 1 },
  { key: "week", label: "Last 7 days", days: 6 },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

function rangeDates(key: RangeKey) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date();
  to.setHours(23, 59, 59, 999);
  if (key === "yesterday") {
    from.setDate(from.getDate() - 1);
    to.setDate(to.getDate() - 1);
  } else if (key === "week") from.setDate(from.getDate() - 6);
  return { from, to };
}

/** Sales that can be chosen: synced sales (debt payments and unsent records can't). */
const choosable = (a: ShownActivity) => a.kind === "sale" && !a.pending;

export default function SalesPage() {
  const b = useBusiness();
  const [range, setRange] = useState<RangeKey>("today");
  const list = useLoader(`activity:${b.branch.id}:${range}:${b.includeCosts}`, () => {
    const { from, to } = rangeDates(range);
    return fetchActivities(b.business.id, b.branch.id, { from, to, limit: 200, includeCosts: b.includeCosts });
  });
  const shown = useMemo(() => {
    if (!list.data) return undefined;
    const { from, to } = rangeDates(range);
    return overlayActivities(list.data, b.pending, from, to);
  }, [list.data, b.pending, range]);
  const totals = useMemo(() => {
    const rows = shown ?? [];
    return {
      received: rows.reduce((s, a) => s + Number(a.amount_paid ?? 0), 0),
      owed: rows.filter((a) => a.kind === "sale").reduce((s, a) => s + Number(a.amount_owed ?? 0), 0),
      sales: rows.filter((a) => a.kind === "sale").length,
    };
  }, [shown]);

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
        subtitle={`${b.branch.name}`}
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
      <div role="tablist" aria-label="Period" className="inline-flex p-1 rounded-[14px] bg-ra-paper-deep mb-5">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            role="tab"
            aria-selected={range === r.key}
            onClick={() => {
              setRange(r.key);
              setPicked(new Set());
            }}
            className={`px-4 h-9 rounded-[11px] text-[14px] font-medium ${range === r.key ? "bg-ra-card text-ra-ink shadow-[0_1px_2px_rgba(0,18,25,0.08)]" : "text-ra-graphite"}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      {list.error && <LoadError message="Couldn't load sales." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />
      <div className="grid grid-cols-3 gap-2.5 mb-5">
        <Figure label="Received" value={shown ? naira(totals.received) : null} />
        <Figure label="Sales" value={shown ? String(totals.sales) : null} />
        <Figure label="Owed" value={shown ? naira(totals.owed) : null} red={totals.owed > 0} />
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
      <ListCard title="Sales and debt payments" empty={shown && shown.length === 0 ? <EmptyRow text="Nothing recorded in this period." /> : undefined}>
        {(shown ?? []).map((a) => (
          <ActivityRow
            key={`${a.kind}-${a.id}`}
            a={a}
            showDay={range === "week"}
            select={selecting ? { selected: picked.has(a.id), disabled: !choosable(a), onToggle: () => toggle(a.id) } : undefined}
          />
        ))}
      </ListCard>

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
