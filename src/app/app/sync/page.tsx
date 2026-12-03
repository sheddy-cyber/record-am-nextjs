"use client";

import { useState } from "react";
import { useAppSession } from "@/components/app/AppSession";
import { PageHeader } from "@/components/app/Page";
import { EmptyRow, ListCard } from "@/components/app/records";
import { outboxCounts } from "@/components/app/SyncStatus";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Badge, Button } from "@/components/ra/ui";
import { dayOf, naira, timeOf } from "@/lib/format";
import { discardItem, retryItem, syncOutbox, useOutbox, type OutboxItem } from "@/lib/data/outbox";

const KIND: Record<string, string> = {
  sale: "Sale",
  expense: "Expense",
  debt: "Debt",
  repayment: "Debt payment",
  product: "New product",
  restock: "Restock",
  sale_edit: "Sale change",
  sale_delete: "Sale deleted",
  repayment_delete: "Payment deleted",
};

function amountOf(item: OutboxItem): number | null {
  const m = item.meta;
  if (m?.activity) return Number(m.activity.kind === "sale" ? m.activity.total_amount : m.activity.amount_paid);
  if (m?.expense) return Number(m.expense.amount);
  if (m?.newDebt) return Number(m.newDebt.balance);
  return null;
}

/** Records kept on this device: waiting to sync, or refused by the server and needing a decision. */
export default function SyncPage() {
  const { session, online } = useAppSession();
  const { items, syncing, lastSyncedAt } = useOutbox();
  const { waiting, failed } = outboxCounts(items);
  const [discarding, setDiscarding] = useState<OutboxItem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const needsAttention = items.filter((i) => i.status === "failed");
  const queued = items.filter((i) => i.status === "pending");

  return (
    <>
      <PageHeader
        title="Sync"
        subtitle={
          items.length === 0
            ? "Everything recorded on this device is saved to your account."
            : `${waiting} waiting · ${failed} need${failed === 1 ? "s" : ""} attention`
        }
        actions={
          <Button
            variant="secondary"
            icon="refresh-cw"
            loading={syncing}
            disabled={!online || waiting === 0}
            onClick={() => void syncOutbox(session.userId)}
          >
            Sync now
          </Button>
        }
      />
      <div className="flex flex-col gap-6 max-w-[720px]">
        {!online && waiting > 0 ? (
          <p className="rounded-[14px] bg-ra-amber-tint text-ra-amber-text p-3 text-[14px] flex items-center gap-2">
            <Icon name="wifi-off" size={17} />{" "}You&apos;re offline. These records are safe on this device and will sync on their own.
          </p>
        ) : null}

        {needsAttention.length > 0 && (
          <ListCard title="Needs attention">
            {needsAttention.map((item) => (
              <Row key={item.id} item={item}>
                <p className="text-[13.5px] text-ra-red-text mt-1">{item.lastError}</p>
                <div className="flex gap-2 mt-2.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="refresh-cw"
                    loading={busy === item.id}
                    disabled={!online}
                    onClick={async () => {
                      setBusy(item.id);
                      await retryItem(session.userId, item.id);
                      setBusy(null);
                    }}
                  >
                    Try again
                  </Button>
                  <Button size="sm" variant="danger-soft" icon="x" onClick={() => setDiscarding(item)}>
                    Discard
                  </Button>
                </div>
              </Row>
            ))}
          </ListCard>
        )}

        <ListCard title="Waiting to sync" empty={queued.length === 0 ? <EmptyRow text="Nothing is waiting." /> : undefined}>
          {queued.map((item) => (
            <Row key={item.id} item={item}>
              {item.attempts > 0 && item.lastError ? <p className="text-[13px] text-ra-stone mt-0.5">{item.lastError}</p> : null}
            </Row>
          ))}
        </ListCard>

        <p className="text-[13px] text-ra-stone">
          Records are kept on this device until your account has them, so nothing is lost if the connection drops, and nothing is
          counted twice if it is sent again.
          {lastSyncedAt ? ` Last checked ${timeOf(lastSyncedAt)}.` : ""}
        </p>
      </div>

      {discarding && (
        <Sheet title="Discard this record?" onClose={() => setDiscarding(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {discarding.summary.replace(/ saved$| added$/, "")}{" "}will be deleted from this device and never reach your account. This
            can&apos;t be undone.
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setDiscarding(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              full
              onClick={async () => {
                await discardItem(session.userId, discarding.id);
                setDiscarding(null);
              }}
            >
              Discard
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Row({ item, children }: { item: OutboxItem; children?: React.ReactNode }) {
  const amount = amountOf(item);
  return (
    <li className="flex items-start gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
      <span
        className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 ${
          item.status === "failed" ? "bg-ra-red-tint text-ra-red-text" : "bg-ra-paper-deep text-ra-ink"
        }`}
      >
        <Icon name={item.status === "failed" ? "alert-triangle" : "clock"} size={20} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="text-[15px] font-medium truncate">{item.summary.replace(/ saved$/, "")}</span>
          <Badge tone="neutral">{KIND[item.kind] ?? item.kind}</Badge>
        </span>
        <span className="block text-[13px] text-ra-stone">
          {dayOf(item.createdAt)}, {timeOf(item.createdAt)}
          {amount !== null ? ` · ${naira(amount)}` : ""}
        </span>
        {children}
      </span>
    </li>
  );
}
