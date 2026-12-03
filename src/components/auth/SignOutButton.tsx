"use client";

import { useState } from "react";
import { signOutEverywhereLocal } from "@/lib/client/clearLocalData";

export default function SignOutButton({ className = "" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await signOutEverywhereLocal();
      }}
      className={className || "text-[14px] font-bold text-navy hover:underline disabled:opacity-60"}
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
