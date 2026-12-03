"use client";

import { useState } from "react";
import { signOutEverywhereLocal } from "@/lib/client/clearLocalData";
import { readLocalSession } from "@/lib/client/session";
import { syncOutbox, waitingCount } from "@/lib/data/outbox";
import Icon from "@/components/ra/Icon";
import Sheet from "@/components/app/Sheet";
import { Button } from "@/components/ra/ui";

/**
 * Signing out deletes everything this browser keeps for the account. Records
 * not yet synced are sent first; any that still can't be sent are named and
 * the person decides.
 */
export default function SignOutButton({ className, showIcon }: { className?: string; showIcon?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [unsynced, setUnsynced] = useState(0);

  const start = async () => {
    setBusy(true);
    const userId = readLocalSession()?.userId;
    if (userId) {
      let left = await waitingCount(userId).catch(() => 0);
      if (left > 0 && navigator.onLine) {
        await Promise.race([syncOutbox(userId), new Promise((r) => setTimeout(r, 8000))]);
        left = await waitingCount(userId).catch(() => 0);
      }
      if (left > 0) {
        setUnsynced(left);
        setBusy(false);
        return;
      }
    }
    await signOutEverywhereLocal();
  };

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={start}
        className={className ?? "inline-flex items-center gap-2 text-[14.5px] font-semibold text-ra-ink hover:opacity-70 disabled:opacity-50"}
      >
        {showIcon ? <Icon name="log-out" size={19} /> : null}
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {unsynced > 0 && (
        <Sheet title="Records not synced" onClose={() => setUnsynced(0)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {unsynced === 1 ? "1 record on this device hasn't" : `${unsynced} records on this device haven't`} reached your account yet.
            Signing out now deletes {unsynced === 1 ? "it" : "them"} for good. Stay signed in and connect to the internet to sync first.
          </p>
          <div className="flex flex-col gap-2.5">
            <Button full onClick={() => setUnsynced(0)}>
              Stay signed in
            </Button>
            <Button
              variant="danger-soft"
              full
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await signOutEverywhereLocal();
              }}
            >
              Sign out and delete {unsynced === 1 ? "it" : "them"}
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}
