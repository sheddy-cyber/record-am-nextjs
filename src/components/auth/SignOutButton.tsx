"use client";

import { useState } from "react";
import { signOutEverywhereLocal } from "@/lib/client/clearLocalData";
import Icon from "@/components/ra/Icon";

export default function SignOutButton({ className, showIcon }: { className?: string; showIcon?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await signOutEverywhereLocal();
      }}
      className={className ?? "inline-flex items-center gap-2 text-[14.5px] font-semibold text-ra-ink hover:opacity-70 disabled:opacity-50"}
    >
      {showIcon ? <Icon name="log-out" size={19} /> : null}
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
