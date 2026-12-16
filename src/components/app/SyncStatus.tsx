"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/ra/Icon";
import { SAVED_OFFLINE_EVENT, useOutbox, type OutboxItem } from "@/lib/data/outbox";

export function outboxCounts(items: OutboxItem[]) {
  const failed = items.filter((i) => i.status === "failed").length;
  return { waiting: items.length - failed, failed };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * One line under the offline banner: how many records are still on this
 * device, and a way to the records the server refused. Hidden when all is synced.
 */
export function SyncBanner({ online }: { online: boolean }) {
  const { items, syncing } = useOutbox();
  const { waiting, failed } = outboxCounts(items);
  if (failed > 0)
    return (
      <div role="status" className="bg-ra-red-tint text-ra-red-text border-b border-ra-line">
        <Link
          href="/app/sync"
          className="mx-auto max-w-[1120px] px-5 sm:px-8 lg:px-12 py-2.5 flex items-center gap-2 text-[14px] hover:opacity-80"
        >
          <Icon name="alert-triangle" size={17} />
          <span className="flex-1">
            <strong className="font-semibold">{plural(failed, "record wasn't saved.", "records weren't saved.")}</strong> Review
            {failed === 1 ? " it" : " them"} to fix or discard.
          </span>
          <Icon name="chevron-right" size={17} />
        </Link>
      </div>
    );
  if (waiting === 0) return null;
  return (
    <div role="status" className="bg-ra-paper-deep text-ra-graphite border-b border-ra-line">
      <Link href="/app/sync" className="mx-auto max-w-[1120px] px-5 sm:px-8 lg:px-12 py-2.5 flex items-center gap-2 text-[14px] hover:opacity-80">
        <Icon name="refresh-cw" size={16} className={syncing && online ? "animate-spin" : ""} />
        <span className="flex-1">
          {plural(waiting, "record", "records")} saved on this device{" "}
          {online ? (syncing ? "· syncing now" : "· will sync shortly") : "· will sync when you're back online"}
        </span>
        <Icon name="chevron-right" size={17} />
      </Link>
    </div>
  );
}

/** Short note after a save that was kept on this device (the sale screen says it itself). */
export function SavedOfflineToast() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onSaved = (e: Event) => {
      // The sale screen says it itself (an edit returns to the list, so it gets the note).
      if (window.location.pathname === "/app/sales/new" && !window.location.search.includes("edit=")) return;
      setText(String((e as CustomEvent).detail ?? "Saved"));
      clearTimeout(timer);
      timer = setTimeout(() => setText(null), 5000);
    };
    window.addEventListener(SAVED_OFFLINE_EVENT, onSaved);
    return () => {
      window.removeEventListener(SAVED_OFFLINE_EVENT, onSaved);
      clearTimeout(timer);
    };
  }, []);
  if (!text) return null;
  return (
    <div
      role="status"
      className="fixed z-40 left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-8 w-[calc(100%-32px)] max-w-[420px] rounded-[16px] bg-ra-ink text-ra-paper px-4 py-3 shadow-[0_8px_24px_rgba(0,18,25,0.18)] flex items-start gap-2.5 text-[14px]"
    >
      <Icon name="check" size={18} className="mt-px shrink-0" />
      <span>
        <strong className="font-semibold">{text} on this device.</strong>{" "}It will sync when you&apos;re back online.
      </span>
    </div>
  );
}
